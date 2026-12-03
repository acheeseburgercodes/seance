import { z } from 'zod';
import type { AgentConfig, Assessment, AttemptResult, Concept, ExplanationLevel, Flashcard, Question, QuestionType, SourceRef } from '@shared/types';
import type { DB } from '../database/db';
import { json } from '../database/db';
import type { ProviderService } from '../intelligence/providers/providerService';
import { extractJson } from '../intelligence/orchestration/planner';
import type { SearchService } from '../retrieval/search';
import { LEVEL_GUIDE } from '../intelligence/runtimes/types';
import { SAFETY_PREAMBLE } from '../intelligence/runtimes/native';
import { SeanceError, newId, now, truncate } from '../util';
import { evaluateMath } from './math';

const conceptSchema = z.preprocess((raw) => {
  if (typeof raw === 'string') return { name: raw };
  if (!raw || typeof raw !== 'object') return raw;
  const c = { ...(raw as Record<string, unknown>) };
  c.name ??= c.title ?? c.concept;
  c.summary ??= c.description ?? c.definition ?? '';
  if (typeof c.summary !== 'string') c.summary = String(c.summary);
  c.summary = (c.summary as string).slice(0, 600);
  if (typeof c.prerequisites === 'string') c.prerequisites = (c.prerequisites as string).split(/,\s*/).filter(Boolean);
  if (Array.isArray(c.prerequisites)) c.prerequisites = c.prerequisites.map(String).slice(0, 8);
  if (c.parent != null && typeof c.parent !== 'string') c.parent = null;
  return c;
}, z.object({
  name: z.string().min(1).max(120),
  summary: z.string().max(600).default(''),
  parent: z.string().max(120).nullable().optional(),
  prerequisites: z.array(z.string().max(120)).max(8).default([]),
}));
export const conceptMapSchema = z.preprocess(
  (v) => (Array.isArray(v) ? { concepts: v } : v),
  z.object({ concepts: z.array(z.unknown()).min(1).max(60) }).transform((o, ctx) => {
    const ok = o.concepts.map((c) => conceptSchema.safeParse(c)).filter((r) => r.success).map((r) => r.data!).slice(0, 40);
    if (!ok.length) ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'no valid concepts' });
    return { concepts: ok };
  }),
);

// Small local models vary their JSON: numbers instead of strings, "multiple_choice", "question" instead of "prompt",
// a bare array instead of {questions}. Normalise those shapes, then validate strictly.
const text = (max: number) => z.preprocess((v) => (v == null ? v : typeof v === 'string' ? v : JSON.stringify(v)), z.string().max(max));
const TYPE_ALIASES: Record<string, string> = { multiple_choice: 'mcq', 'multiple-choice': 'mcq', mc: 'mcq', short_answer: 'short', numeric: 'numerical', number: 'numerical', calculation: 'numerical', long_answer: 'long', essay: 'long', code: 'code_output', debug: 'debugging', concept: 'conceptual' };
const questionSchema = z.preprocess((raw) => {
  if (!raw || typeof raw !== 'object') return raw;
  const q = { ...(raw as Record<string, unknown>) };
  q.prompt ??= q.question ?? q.text;
  q.answer ??= q.correct_answer ?? q.correctAnswer ?? q.solution;
  const t = String(q.type ?? (Array.isArray(q.options) && q.options.length ? 'mcq' : 'short')).toLowerCase().replace(/\s+/g, '_');
  q.type = TYPE_ALIASES[t] ?? t;
  if (typeof q.difficulty !== 'number') q.difficulty = Number(q.difficulty) || 2;
  q.difficulty = Math.min(5, Math.max(1, Math.round(q.difficulty as number)));
  if (Array.isArray(q.options)) q.options = q.options.slice(0, 6).map((o) => (typeof o === 'string' ? o : JSON.stringify(o)));
  if (q.hint != null && typeof q.hint !== 'string') q.hint = String(q.hint);
  return q;
}, z.object({
  type: z.enum(['mcq', 'short', 'numerical', 'code_output', 'debugging', 'conceptual', 'long', 'viva']),
  prompt: text(4000).pipe(z.string().min(5)),
  options: z.array(z.string().max(500)).max(6).default([]),
  answer: text(4000).pipe(z.string().min(1)),
  explanation: text(4000).default(''),
  hint: z.string().max(600).nullable().optional(),
  difficulty: z.number().int().min(1).max(5).default(2),
  concept: text(120).nullable().optional(),
  source: text(400).nullable().optional(),
}));
export const questionsSchema = z.preprocess(
  (v) => (Array.isArray(v) ? { questions: v } : v),
  z.object({ questions: z.array(z.unknown()).min(1).max(20) }).transform((o, ctx) => {
    // Keep the questions that validate; drop the rest instead of failing the whole trial.
    const ok = o.questions.map((q) => questionSchema.safeParse(q)).filter((r) => r.success).map((r) => r.data!);
    if (!ok.length) ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'no valid questions' });
    return { questions: ok };
  }),
);
const gradeSchema = z.object({ score: z.number().min(0).max(1), correct: z.boolean(), feedback: z.string().max(3000) });
const cardsSchema = z.object({ cards: z.array(z.object({ front: z.string().min(1).max(600), back: z.string().min(1).max(2000) })).min(1).max(30) });

interface ConceptRow { id: string; workspace_id: string; name: string; summary: string; parent_id: string | null; depth: number; ordinal: number; prerequisites: string; origin: Concept['origin']; viewed: number; last_studied_at: number | null }

/** Academic intelligence: concept maps, assessments, grading, flashcards and mastery tracking. */
export class AcademicService {
  constructor(
    private readonly db: DB,
    private readonly providers: ProviderService,
    private readonly search: SearchService,
    private readonly agent: (id: string) => AgentConfig,
  ) {}

  private model(agentId: string): { providerId: string; modelId: string | null; agent: AgentConfig } {
    const a = this.agent(agentId);
    if (!a.enabled) throw new SeanceError('agent_disabled', `${a.name} is disabled.`);
    if (!a.providerId) throw new SeanceError('no_provider', `${a.name} needs a model provider for this. Assign one in the Summoning Forge.`);
    return { providerId: a.providerId, modelId: a.modelId, agent: a };
  }

  private async json<T>(agentId: string, workspaceId: string, system: string, user: string, schema: z.ZodType<T, z.ZodTypeDef, unknown>, files: string[], purpose: string, maxTokens = 2500): Promise<T> {
    const { providerId, modelId, agent } = this.model(agentId);
    // Structured study output is long; allow the provider's own timeout when it is the larger one.
    const timeoutMs = Math.max(agent.budget.timeoutMs, this.providers.get(providerId).timeoutMs);
    for (let attempt = 0; attempt < 2; attempt++) {
      const res = await this.providers.complete(providerId, {
        model: modelId, jsonMode: true, temperature: attempt ? 0.2 : agent.temperature ?? 0.4, maxTokens, signal: AbortSignal.timeout(timeoutMs),
        messages: [{ role: 'system', content: `${SAFETY_PREAMBLE}\n\n${agent.instructions}\n\n${system}\nReply with JSON only.` }, { role: 'user', content: user }],
      }, { agentId, workspaceId, executionId: null, files, purpose, explicit: true });
      try {
        const parsed = schema.safeParse(extractJson(res.text));
        if (parsed.success) return parsed.data;
      } catch { /* retry once */ }
    }
    throw new SeanceError('invalid_model_output', 'The model did not return valid structured output after two attempts. Try a larger model.');
  }

  // ---------------------------------------------------------------- concepts

  list(workspaceId: string): Concept[] {
    const rows = this.db.prepare('SELECT * FROM concepts WHERE workspace_id = ? ORDER BY depth, ordinal').all(workspaceId) as ConceptRow[];
    const mastery = new Map((this.db.prepare(`SELECT q.concept_id id, AVG(a.score) m, COUNT(a.id) n FROM attempts a JOIN questions q ON q.id = a.question_id JOIN assessments s ON s.id = q.assessment_id
                                              WHERE s.workspace_id = ? AND q.concept_id IS NOT NULL GROUP BY q.concept_id`).all(workspaceId) as Array<{ id: string; m: number; n: number }>).map((r) => [r.id, r]));
    return rows.map((r) => ({
      id: r.id, workspaceId: r.workspace_id, name: r.name, summary: r.summary, parentId: r.parent_id, depth: r.depth, ordinal: r.ordinal,
      prerequisites: json<string[]>(r.prerequisites, []), origin: r.origin, viewed: r.viewed, mastery: mastery.get(r.id)?.m ?? 0, attempts: mastery.get(r.id)?.n ?? 0, lastStudiedAt: r.last_studied_at,
    }));
  }

  add(workspaceId: string, name: string, summary: string, parentId: string | null): Concept {
    const id = newId('cpt');
    const depth = parentId ? ((this.db.prepare('SELECT depth FROM concepts WHERE id = ?').get(parentId) as { depth: number } | undefined)?.depth ?? 0) + 1 : 0;
    const ordinal = (this.db.prepare('SELECT COUNT(*) n FROM concepts WHERE workspace_id = ?').get(workspaceId) as { n: number }).n;
    this.db.prepare('INSERT INTO concepts (id, workspace_id, name, summary, parent_id, depth, ordinal, prerequisites, origin, created_at) VALUES (?,?,?,?,?,?,?,?,?,?)')
      .run(id, workspaceId, name, summary, parentId, depth, ordinal, '[]', 'user', now());
    return this.list(workspaceId).find((c) => c.id === id)!;
  }

  viewed(id: string): void {
    this.db.prepare('UPDATE concepts SET viewed = viewed + 1, last_studied_at = ? WHERE id = ?').run(now(), id);
  }

  /** Generates a concept structure for a topic, grounded in imported documents when available. */
  async generate(workspaceId: string, topic: string, level: ExplanationLevel): Promise<Concept[]> {
    const ctx = await this.search.context(workspaceId, topic, 2500);
    const grounded = ctx.refs.length > 0;
    const data = await this.json('oracle', workspaceId,
      'Build a learning map for the topic: 8-20 concepts ordered from fundamentals to advanced. Each concept has a one-sentence summary, an optional parent (another concept name) and prerequisite concept names from the same list.',
      `Topic: ${topic}\nLearner level: ${LEVEL_GUIDE[level]}\n${grounded ? `Use these course materials where relevant:\n${ctx.text}` : 'No course materials are imported; use general knowledge.'}\nReturn {"concepts":[{"name","summary","parent","prerequisites"}]}`,
      conceptMapSchema, ctx.refs.map((r) => r.relPath), `Concept map for "${truncate(topic, 60)}"`, 3000);
    const existing = new Map(this.list(workspaceId).map((c) => [c.name.toLowerCase(), c.id]));
    const ids = new Map<string, string>();
    const t = now();
    this.db.transaction(() => {
      const base = existing.size;
      data.concepts.forEach((c, i) => {
        const key = c.name.toLowerCase();
        if (existing.has(key)) { ids.set(key, existing.get(key)!); return; }
        const id = newId('cpt');
        ids.set(key, id);
        this.db.prepare('INSERT INTO concepts (id, workspace_id, name, summary, parent_id, depth, ordinal, prerequisites, origin, created_at) VALUES (?,?,?,?,?,?,?,?,?,?)')
          .run(id, workspaceId, c.name, c.summary, null, 0, base + i, '[]', grounded ? 'document' : 'model', t);
      });
      for (const c of data.concepts) {
        const id = ids.get(c.name.toLowerCase())!;
        const parent = c.parent ? ids.get(c.parent.toLowerCase()) ?? null : null;
        const prereqs = c.prerequisites.map((p) => ids.get(p.toLowerCase())).filter((x): x is string => !!x && x !== id);
        this.db.prepare('UPDATE concepts SET parent_id = COALESCE(?, parent_id), depth = ?, prerequisites = ? WHERE id = ?').run(parent, parent ? 1 : 0, JSON.stringify(prereqs), id);
      }
    })();
    return this.list(workspaceId);
  }

  /** Recommends the next concept: unmet prerequisites first, then lowest demonstrated mastery. */
  next(workspaceId: string): { concept: Concept | null; reason: string } {
    const cs = this.list(workspaceId);
    if (!cs.length) return { concept: null, reason: 'No concepts yet. Enter a topic to build a learning map.' };
    const byId = new Map(cs.map((c) => [c.id, c]));
    const ready = cs.filter((c) => c.mastery < 0.8 && c.prerequisites.every((p) => (byId.get(p)?.mastery ?? 1) >= 0.6));
    const pick = ready.sort((a, b) => a.viewed - b.viewed || a.mastery - b.mastery || a.ordinal - b.ordinal)[0];
    if (pick) return { concept: pick, reason: pick.viewed === 0 ? 'Its prerequisites are in place and you have not studied it yet.' : `Mastery ${Math.round(pick.mastery * 100)}% — practise it to demonstrate understanding.` };
    const weakest = [...cs].sort((a, b) => a.mastery - b.mastery)[0]!;
    return { concept: weakest, reason: 'Review a prerequisite you have not yet demonstrated.' };
  }

  // ---------------------------------------------------------------- assessments

  async generateAssessment(input: { workspaceId: string; conceptIds: string[]; topic: string | null; count: number; types: QuestionType[]; difficulty: number; fromDocuments: boolean }): Promise<Assessment> {
    const concepts = this.list(input.workspaceId).filter((c) => input.conceptIds.includes(c.id));
    const topic = input.topic ?? concepts.map((c) => c.name).join(', ');
    if (!topic) throw new SeanceError('no_topic', 'Choose concepts or enter a topic.');
    const ctx = input.fromDocuments ? await this.search.context(input.workspaceId, topic, 3500) : { text: '', refs: [] as SourceRef[], tokens: 0 };
    const data = await this.json('spectre', input.workspaceId,
      `Write exactly ${input.count} assessment questions. Types allowed: ${input.types.join(', ')}. Difficulty around ${input.difficulty} of 5.
For mcq give 4 options and set "answer" to the exact text of the correct option. For numerical give the numeric answer with units in "answer". For code_output include the code in the prompt.
Each question: {"type","prompt","options","answer","explanation","hint","difficulty","concept","source"} where "source" is a citation tag from the material if the question comes from it, else null.`,
      `Topic: ${topic}\nConcepts: ${concepts.map((c) => c.name).join(', ') || topic}\n${ctx.text ? `Material:\n${ctx.text}` : 'No material: use standard curriculum knowledge.'}\nReturn {"questions":[...]}`,
      questionsSchema, ctx.refs.map((r) => r.relPath), `Assessment on "${truncate(topic, 60)}"`, 4000);
    const id = newId('asm');
    const cid = (name?: string | null) => (name ? concepts.find((c) => c.name.toLowerCase() === name.toLowerCase())?.id ?? (concepts.length === 1 ? concepts[0]!.id : null) : concepts.length === 1 ? concepts[0]!.id : null);
    this.db.transaction(() => {
      this.db.prepare('INSERT INTO assessments (id, workspace_id, title, concept_ids, created_at) VALUES (?,?,?,?,?)').run(id, input.workspaceId, truncate(topic, 100), JSON.stringify(input.conceptIds), now());
      data.questions.slice(0, input.count).forEach((q, i) => {
        const sources = q.source ? [{ relPath: q.source.replace(/^\[\[|\]\]$/g, '').split(/[:#]/)[0]! }] : [];
        this.db.prepare('INSERT INTO questions (id, assessment_id, concept_id, type, prompt, options, answer, explanation, hint, difficulty, sources, ordinal) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)')
          .run(newId('q'), id, cid(q.concept), q.type, q.prompt, JSON.stringify(q.type === 'mcq' ? q.options : []), q.answer, q.explanation, q.hint ?? null, q.difficulty, JSON.stringify(sources), i);
      });
    })();
    return this.listAssessments(input.workspaceId).find((a) => a.id === id)!;
  }

  listAssessments(workspaceId: string): Assessment[] {
    return (this.db.prepare(`SELECT s.id, s.workspace_id, s.title, s.concept_ids, s.created_at,
                               (SELECT COUNT(*) FROM questions q WHERE q.assessment_id = s.id) qc,
                               (SELECT COUNT(DISTINCT a.question_id) FROM attempts a JOIN questions q ON q.id = a.question_id WHERE q.assessment_id = s.id) answered,
                               (SELECT AVG(a.score) FROM attempts a JOIN questions q ON q.id = a.question_id WHERE q.assessment_id = s.id) avg
                             FROM assessments s WHERE s.workspace_id = ? ORDER BY s.created_at DESC`).all(workspaceId) as Array<{ id: string; workspace_id: string; title: string; concept_ids: string; created_at: number; qc: number; answered: number; avg: number | null }>)
      .map((r) => ({ id: r.id, workspaceId: r.workspace_id, title: r.title, conceptIds: json(r.concept_ids, []), createdAt: r.created_at, questionCount: r.qc, answered: r.answered, averageScore: r.avg }));
  }

  /** Questions without their answers. Answers are revealed only in the result of an attempt. */
  questions(assessmentId: string): Array<Question & { attempted: AttemptResult | null }> {
    const rows = this.db.prepare('SELECT * FROM questions WHERE assessment_id = ? ORDER BY ordinal').all(assessmentId) as Array<{ id: string; assessment_id: string; concept_id: string | null; type: QuestionType; prompt: string; options: string; answer: string; explanation: string; hint: string | null; difficulty: number; sources: string }>;
    return rows.map((r) => {
      const last = this.db.prepare('SELECT correct, score, feedback, graded_by FROM attempts WHERE question_id = ? ORDER BY ts DESC LIMIT 1').get(r.id) as { correct: number; score: number; feedback: string; graded_by: AttemptResult['gradedBy'] } | undefined;
      return {
        id: r.id, assessmentId: r.assessment_id, conceptId: r.concept_id, type: r.type, prompt: r.prompt, options: json(r.options, []), hint: null,
        difficulty: Math.min(5, Math.max(1, r.difficulty)) as Question['difficulty'], sources: json(r.sources, []),
        attempted: last ? { questionId: r.id, correct: !!last.correct, score: last.score, feedback: last.feedback, explanation: r.explanation, expected: r.answer, gradedBy: last.graded_by } : null,
      };
    });
  }

  hint(questionId: string): string | null {
    return (this.db.prepare('SELECT hint FROM questions WHERE id = ?').get(questionId) as { hint: string | null } | undefined)?.hint ?? null;
  }

  /** Grades deterministically where possible (MCQ, numerical); otherwise asks the Spectre with a rubric. */
  async answer(questionId: string, answer: string): Promise<AttemptResult> {
    const q = this.db.prepare('SELECT q.*, s.workspace_id FROM questions q JOIN assessments s ON s.id = q.assessment_id WHERE q.id = ?').get(questionId) as { id: string; type: QuestionType; prompt: string; options: string; answer: string; explanation: string; workspace_id: string } | undefined;
    if (!q) throw new SeanceError('not_found', 'Question not found');
    let result: Omit<AttemptResult, 'questionId' | 'explanation' | 'expected'>;
    const norm = (s: string) => s.trim().toLowerCase().replace(/\s+/g, ' ').replace(/[.。]$/, '');
    if (q.type === 'mcq') {
      const opts = json<string[]>(q.options, []);
      const chosen = /^[a-d]$/i.test(answer.trim()) ? opts['abcd'.indexOf(answer.trim().toLowerCase())] ?? answer : answer;
      const correct = norm(chosen) === norm(q.answer) || (/^[a-d]$/i.test(q.answer.trim()) && opts['abcd'.indexOf(q.answer.trim().toLowerCase())] === chosen);
      result = { correct, score: correct ? 1 : 0, feedback: correct ? 'Correct.' : 'Not quite.', gradedBy: 'deterministic' };
    } else if (q.type === 'numerical' && numeric(q.answer) !== null && numeric(answer) !== null) {
      const exp = numeric(q.answer)!, got = numeric(answer)!;
      const tol = Math.max(Math.abs(exp) * 0.01, 1e-9);
      const correct = Math.abs(exp - got) <= tol;
      result = { correct, score: correct ? 1 : Math.abs(exp - got) <= tol * 5 ? 0.5 : 0, feedback: correct ? 'Correct within 1% tolerance.' : `Expected about ${exp}.`, gradedBy: 'deterministic' };
    } else {
      const g = await this.json('spectre', q.workspace_id,
        'Grade the learner\'s answer against the reference. Give partial credit. Score 0..1; correct=true if score >= 0.7. Feedback: what was right, what was missing, how to improve.',
        `Question (${q.type}): ${q.prompt}\nReference answer: ${q.answer}\nLearner answer: ${answer.slice(0, 6000)}\nReturn {"score","correct","feedback"}`,
        gradeSchema, [], 'Grading a learner answer', 800);
      result = { correct: g.correct, score: g.score, feedback: g.feedback, gradedBy: 'model' };
    }
    this.db.prepare('INSERT INTO attempts (question_id, answer, correct, score, feedback, graded_by, ts) VALUES (?,?,?,?,?,?,?)').run(questionId, answer, result.correct ? 1 : 0, result.score, result.feedback, result.gradedBy, now());
    return { ...result, questionId, explanation: q.explanation, expected: q.answer };
  }

  mastery(workspaceId: string) {
    return this.list(workspaceId).map((c) => ({
      conceptId: c.id, name: c.name, viewed: c.viewed, attempts: c.attempts, mastery: c.mastery,
      status: (c.attempts > 0 && c.mastery >= 0.7 ? 'demonstrated' : c.attempts > 0 ? 'practising' : c.viewed > 0 ? 'viewed' : 'unseen') as 'unseen' | 'viewed' | 'practising' | 'demonstrated',
    }));
  }

  // ---------------------------------------------------------------- flashcards (SM-2 style)

  cards(workspaceId: string): Flashcard[] {
    return (this.db.prepare('SELECT * FROM flashcards WHERE workspace_id = ? ORDER BY due_at').all(workspaceId) as Array<{ id: string; workspace_id: string; concept_id: string | null; front: string; back: string; due_at: number; interval_days: number; ease: number }>)
      .map((r) => ({ id: r.id, workspaceId: r.workspace_id, conceptId: r.concept_id, front: r.front, back: r.back, dueAt: r.due_at, intervalDays: r.interval_days, ease: r.ease }));
  }

  async generateCards(workspaceId: string, conceptId: string | null, topic: string | null, count: number): Promise<Flashcard[]> {
    const name = conceptId ? this.list(workspaceId).find((c) => c.id === conceptId)?.name ?? topic : topic;
    if (!name) throw new SeanceError('no_topic', 'Choose a concept or enter a topic.');
    const ctx = await this.search.context(workspaceId, name, 2500);
    const data = await this.json('spectre', workspaceId, `Write ${count} concise flashcards (front: a question or cue; back: a precise answer).`,
      `Topic: ${name}\n${ctx.text ? `Material:\n${ctx.text}` : ''}\nReturn {"cards":[{"front","back"}]}`, cardsSchema, ctx.refs.map((r) => r.relPath), `Flashcards for "${truncate(name, 60)}"`, 2000);
    const ins = this.db.prepare('INSERT INTO flashcards (id, workspace_id, concept_id, front, back, due_at, created_at) VALUES (?,?,?,?,?,?,?)');
    this.db.transaction(() => { for (const c of data.cards.slice(0, count)) ins.run(newId('card'), workspaceId, conceptId, c.front, c.back, now(), now()); })();
    return this.cards(workspaceId);
  }

  review(id: string, grade: 'again' | 'hard' | 'good' | 'easy'): Flashcard {
    const c = this.db.prepare('SELECT * FROM flashcards WHERE id = ?').get(id) as { workspace_id: string; interval_days: number; ease: number } | undefined;
    if (!c) throw new SeanceError('not_found', 'Card not found');
    const q = { again: 0, hard: 3, good: 4, easy: 5 }[grade];
    let ease = Math.max(1.3, c.ease + (0.1 - (5 - q) * (0.08 + (5 - q) * 0.02)));
    let interval = q === 0 ? 0 : c.interval_days === 0 ? 1 : c.interval_days < 2 ? 3 : c.interval_days * ease;
    if (grade === 'hard') interval = Math.max(1, interval * 0.6);
    if (grade === 'again') ease = Math.max(1.3, c.ease - 0.2);
    const due = now() + (interval === 0 ? 10 * 60_000 : interval * 86_400_000);
    this.db.prepare('UPDATE flashcards SET interval_days = ?, ease = ?, due_at = ? WHERE id = ?').run(interval, ease, due, id);
    return this.cards(c.workspace_id).find((x) => x.id === id)!;
  }
}

function numeric(s: string): number | null {
  const m = /-?\d+(?:\.\d+)?(?:e-?\d+)?/i.exec(s.replace(/,/g, ''));
  if (m) return Number(m[0]);
  const r = evaluateMath(s);
  return r.ok && Number.isFinite(Number(r.result)) ? Number(r.result) : null;
}
