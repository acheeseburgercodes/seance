import { motion } from 'motion/react';
import { Lightbulb, Swords } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import type { Assessment, AttemptResult, Concept, Question, QuestionType } from '@shared/types';
import type { IpcOutputs } from '@shared/ipc';
import { Markdown } from '../components/Markdown';
import { Badge, Button, Empty, Field, Input, Panel, Progress, Textarea, Toggle } from '../components/ui';
import { call } from '../lib/api';
import { attempt, useApp } from '../stores/app';

const TYPES: Array<{ id: QuestionType; label: string }> = [
  { id: 'mcq', label: 'Multiple choice' }, { id: 'short', label: 'Short answer' }, { id: 'numerical', label: 'Numerical' }, { id: 'code_output', label: 'Code output' },
  { id: 'debugging', label: 'Debugging' }, { id: 'conceptual', label: 'Conceptual' }, { id: 'long', label: 'Long answer' }, { id: 'viva', label: 'Viva' },
];

export default function Trial() {
  const { workspace, agents } = useApp();
  const [list, setList] = useState<Assessment[]>([]);
  const [concepts, setConcepts] = useState<Concept[]>([]);
  const [mastery, setMastery] = useState<IpcOutputs['assess.mastery']>([]);
  const [active, setActive] = useState<string | null>(null);
  const [form, setForm] = useState({ conceptIds: [] as string[], topic: '', count: 5, types: ['mcq', 'short', 'numerical'] as QuestionType[], difficulty: 2, fromDocuments: true });
  const [busy, setBusy] = useState(false);
  const [genError, setGenError] = useState<string | null>(null);
  const ready = !!agents.find((a) => a.id === 'spectre' && a.enabled && (a.providerId || a.runtimeId !== 'native'));

  const load = useCallback(async () => {
    if (!workspace) return;
    const [l, c, m] = await Promise.all([call('assess.list', { workspaceId: workspace.id }), call('concepts.list', { workspaceId: workspace.id }), call('assess.mastery', { workspaceId: workspace.id })]);
    setList(l); setConcepts(c); setMastery(m);
  }, [workspace]);
  useEffect(() => { void load(); }, [load]);

  if (!workspace) return <Empty title="Open a workspace to face the Trial" />;
  return (
    <div className="flex h-full">
      <aside className="flex w-[320px] shrink-0 flex-col gap-3 overflow-auto border-r hairline bg-void/50 p-3">
        <h1 className="rite text-sm text-violet-pale glow-text">Trial of the Spirits</h1>
        <Panel title="Summon questions" bodyClass="space-y-2.5 p-3">
          {!ready && <p className="text-[11px] text-warn">The Spectre needs a model provider to write and grade questions.</p>}
          <Field label="Concepts">
            <div className="flex max-h-28 flex-wrap gap-1 overflow-auto">{concepts.map((c) => <button key={c.id} onClick={() => setForm((f) => ({ ...f, conceptIds: f.conceptIds.includes(c.id) ? f.conceptIds.filter((x) => x !== c.id) : [...f.conceptIds, c.id] }))} className={`rounded px-1.5 py-0.5 text-[11px] ${form.conceptIds.includes(c.id) ? 'bg-violet-deep/40 text-violet-pale' : 'bg-void text-muted shadow-rim'}`}>{c.name}</button>)}{!concepts.length && <span className="text-[11px] text-muted">No concepts — use a topic.</span>}</div>
          </Field>
          <Field label="…or topic"><Input value={form.topic} onChange={(e) => setForm({ ...form, topic: e.target.value })} placeholder={workspace.topic ?? 'e.g. process scheduling'} /></Field>
          <Field label="Question types"><div className="flex flex-wrap gap-1">{TYPES.map((t) => <button key={t.id} onClick={() => setForm((f) => ({ ...f, types: f.types.includes(t.id) ? f.types.filter((x) => x !== t.id) : [...f.types, t.id] }))} className={`rounded px-1.5 py-0.5 text-[11px] ${form.types.includes(t.id) ? 'bg-violet-deep/40 text-violet-pale' : 'bg-void text-muted shadow-rim'}`}>{t.label}</button>)}</div></Field>
          <div className="grid grid-cols-2 gap-2">
            <Field label="Count"><Input type="number" min={1} max={20} value={form.count} onChange={(e) => setForm({ ...form, count: Number(e.target.value) })} /></Field>
            <Field label="Difficulty 1–5"><Input type="number" min={1} max={5} value={form.difficulty} onChange={(e) => setForm({ ...form, difficulty: Number(e.target.value) })} /></Field>
          </div>
          <Toggle checked={form.fromDocuments} onChange={(v) => setForm({ ...form, fromDocuments: v })} label={<span className="text-[12px]">Ground in imported material</span>} />
          <Button variant="primary" className="w-full" disabled={!ready || busy || !form.types.length || (!form.conceptIds.length && !(form.topic || workspace.topic))}
            onClick={async () => {
              setBusy(true); setGenError(null);
              try { const a = await call('assess.generate', { workspaceId: workspace.id, ...form, topic: form.topic || (form.conceptIds.length ? null : workspace.topic) }); await load(); setActive(a.id); }
              catch (e) { setGenError((e as Error).message); }
              setBusy(false);
            }}>
            <Swords size={13} /> {busy ? 'The Spectre writes…' : 'Begin the trial'}
          </Button>
          {genError && <p role="alert" className="text-[11.5px] text-bad">{genError}</p>}
        </Panel>
        <div className="rite px-1 text-[10px] text-muted">Previous trials</div>
        {list.map((a) => (
          <button key={a.id} onClick={() => setActive(a.id)} className={`rounded-md p-2 text-left shadow-rim ${active === a.id ? 'bg-violet-deep/20' : 'bg-void hover:bg-surface'}`}>
            <div className="truncate text-[12.5px]">{a.title}</div>
            <div className="mt-1 flex items-center gap-2 text-[10.5px] text-muted">{a.answered}/{a.questionCount} answered{a.averageScore != null && <Badge tone={a.averageScore >= 0.7 ? 'ok' : 'warn'}>{Math.round(a.averageScore * 100)}%</Badge>}</div>
          </button>
        ))}
      </aside>
      <section className="min-w-0 flex-1 overflow-auto">{active ? <Session id={active} onAnswered={() => void load()} /> : <MasteryBoard rows={mastery} />}</section>
    </div>
  );
}

function Session({ id, onAnswered }: { id: string; onAnswered: () => void }) {
  const [qs, setQs] = useState<Array<Question & { attempted: AttemptResult | null }>>([]);
  const [i, setI] = useState(0);
  const [answer, setAnswer] = useState('');
  const [hint, setHint] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { void call('assess.questions', { id }).then((q) => { setQs(q); setI(Math.max(0, q.findIndex((x) => !x.attempted))); }); }, [id]);
  const q = qs[i];
  if (!q) return <Empty title="Summoning questions…" />;
  const done = qs.filter((x) => x.attempted).length;
  const submit = async () => {
    setBusy(true);
    const r = await attempt(() => call('assess.answer', { questionId: q.id, answer }));
    setBusy(false);
    if (r) { setQs((xs) => xs.map((x) => (x.id === q.id ? { ...x, attempted: r } : x))); onAnswered(); }
  };
  return (
    <div className="mx-auto max-w-3xl px-8 py-8">
      <div className="mb-4 flex items-center gap-3 text-xs text-muted"><span>Question {i + 1} of {qs.length}</span><Progress value={done / qs.length} className="flex-1" /><Badge>{q.type.replace('_', ' ')}</Badge><Badge>difficulty {q.difficulty}</Badge></div>
      <motion.div key={q.id} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="panel ornament p-6">
        <Markdown text={q.prompt} className="text-[15px]" />
        {q.sources.length > 0 && <div className="mt-2 text-[11px] text-muted">From: {q.sources.map((s) => s.relPath).join(', ')}</div>}
        {!q.attempted && (
          <div className="mt-5 space-y-3">
            {q.type === 'mcq' ? (
              <div className="space-y-1.5">{q.options.map((o, k) => (
                <button key={k} onClick={() => setAnswer(o)} className={`flex w-full items-center gap-3 rounded-md p-3 text-left text-[13px] shadow-rim ${answer === o ? 'bg-violet-deep/30 shadow-[inset_0_0_0_1px_#9d8cf2]' : 'bg-void hover:bg-surface'}`}><span className="font-mono text-violet-pale">{'ABCD'[k]}</span><Markdown text={o} /></button>
              ))}</div>
            ) : q.type === 'numerical' ? <Input value={answer} onChange={(e) => setAnswer(e.target.value)} placeholder="Your answer, with units" className="font-mono" /> : (
              <Textarea rows={q.type === 'long' || q.type === 'viva' ? 8 : 4} value={answer} onChange={(e) => setAnswer(e.target.value)} placeholder={q.type === 'viva' ? 'Answer as you would aloud to an examiner…' : 'Your answer'} />
            )}
            <div className="flex items-center gap-2">
              <Button size="sm" variant="quiet" onClick={async () => setHint((await call('assess.hint', { id: q.id })).hint ?? 'No hint for this one.')}><Lightbulb size={12} /> Hint</Button>
              {hint && <span className="text-[12px] italic text-muted">{hint}</span>}
              <div className="flex-1" />
              <Button variant="primary" disabled={!answer.trim() || busy} onClick={() => void submit()}>{busy ? 'Grading…' : 'Submit'}</Button>
            </div>
          </div>
        )}
        {q.attempted && (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="mt-5 space-y-3 border-t hairline pt-4">
            <div className="flex items-center gap-2"><Badge tone={q.attempted.correct ? 'ok' : q.attempted.score > 0 ? 'warn' : 'bad'}>{q.attempted.correct ? 'Correct' : q.attempted.score > 0 ? 'Partly correct' : 'Incorrect'} · {Math.round(q.attempted.score * 100)}%</Badge><span className="text-[11px] text-muted">graded {q.attempted.gradedBy === 'model' ? 'by the Spectre (model judgement)' : 'deterministically'}</span></div>
            <Markdown text={q.attempted.feedback} />
            <div className="rounded-md bg-void p-3 shadow-rim"><div className="mb-1 text-[10px] uppercase tracking-wider text-muted">Reference answer</div><Markdown text={q.attempted.expected} />{q.attempted.explanation && <Markdown text={q.attempted.explanation} className="mt-2 text-[13px]" />}</div>
          </motion.div>
        )}
      </motion.div>
      <div className="mt-4 flex justify-between">
        <Button disabled={i === 0} onClick={() => { setI(i - 1); setAnswer(''); setHint(null); }}>Previous</Button>
        <Button disabled={i >= qs.length - 1} onClick={() => { setI(i + 1); setAnswer(''); setHint(null); }}>Next</Button>
      </div>
    </div>
  );
}

function MasteryBoard({ rows }: { rows: IpcOutputs['assess.mastery'] }) {
  const counts = { unseen: 0, viewed: 0, practising: 0, demonstrated: 0 };
  for (const r of rows) counts[r.status]++;
  return (
    <div className="mx-auto max-w-4xl px-8 py-8">
      <h2 className="script text-3xl text-violet-pale">Mastery</h2>
      <p className="mt-1 text-[13px] text-muted">Reading a concept counts as <i>viewed</i>. Only answers in a trial count as <i>demonstrated</i> understanding.</p>
      <div className="mt-5 grid grid-cols-4 gap-3">{(Object.keys(counts) as Array<keyof typeof counts>).map((k) => <div key={k} className="rounded-lg bg-void p-3 shadow-rim"><div className="text-[10px] uppercase tracking-wider text-muted">{k}</div><div className="font-mono text-2xl">{counts[k]}</div></div>)}</div>
      <table className="mt-6 w-full text-[12.5px]">
        <thead className="text-left text-[10.5px] uppercase tracking-wider text-muted"><tr><th className="py-2">Concept</th><th>Viewed</th><th>Answers</th><th className="w-48">Demonstrated</th><th>Status</th></tr></thead>
        <tbody>{rows.map((r) => (
          <tr key={r.conceptId} className="border-t hairline"><td className="py-2">{r.name}</td><td>{r.viewed}</td><td>{r.attempts}</td><td><Progress value={r.mastery} /></td><td><Badge tone={r.status === 'demonstrated' ? 'ok' : r.status === 'practising' ? 'warn' : r.status === 'viewed' ? 'violet' : 'muted'}>{r.status}</Badge></td></tr>
        ))}</tbody>
      </table>
      {!rows.length && <Empty title="No concepts tracked yet">Build a learning map in the Athenaeum.</Empty>}
    </div>
  );
}
