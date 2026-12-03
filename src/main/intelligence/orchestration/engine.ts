import type {
  AgentConfig, AppSettings, ExecutionEvent, ExecutionMode, ExecutionPlan, ExecutionStatus, ExecutionSummary, PlanStep, SourceRef, VerifiedCitation, Workspace,
} from '@shared/types';
import type { AskInput, WorkflowDef } from '@shared/schemas';
import type { DB } from '../../database/db';
import { json } from '../../database/db';
import type { Grimoire } from '../../memory/grimoire';
import { citeTag, numberLines, type SearchService } from '../../retrieval/search';
import { SeanceError, newId, now, sha256, truncate } from '../../util';
import type { AgentService } from '../agents/agentService';
import { isLocalUrl } from '../providers/catalog';
import type { ProviderService } from '../providers/providerService';
import type { ChatMessage } from '../providers/types';
import type { RuntimeService } from '../runtimes/runtimeService';
import type { RuntimeEvent } from '../runtimes/types';
import type { ProjectTools } from '../tools/projectTools';
import { parseCitations, verifyCitations } from './citations';
import { planWithModel } from './planner';
import { routeCoven, routeDirect, routeGuided, routeWorkflow, validatePlan, type RouterContext } from './router';

export interface EngineDeps {
  db: DB;
  providers: ProviderService;
  runtimes: RuntimeService;
  agents: AgentService;
  tools: ProjectTools;
  search: SearchService;
  grimoire: Grimoire;
  settings: () => AppSettings;
  workspace: (id: string) => Workspace;
  emit: (e: ExecutionEvent) => void;
  loadWorkflow: (id: string) => WorkflowDef | null;
  /** Called before an external runtime step so the MCP tool server can grant it this workspace only. */
  onExternalStep?: (workspaceId: string) => void;
}

interface StepResult { status: 'completed' | 'failed' | 'skipped' | 'cancelled' | 'incomplete'; output: string; refs: SourceRef[]; context: string; files: string[]; agentName: string; deterministic: boolean; error?: string }

interface RunState {
  id: string;
  input: AskInput;
  ws: Workspace;
  conversationId: string;
  controller: AbortController;
  plan: ExecutionPlan | null;
  results: Map<string, StepResult>;
  tokensUsed: number;
  approvals: Map<string, (ok: boolean) => void>;
  conditions: Record<string, { source: string; pattern: string; branch: 'true' | 'false' }>;
  retrievedHashes: Map<string, string>;
  history: ChatMessage[];
}

const ACTION_TASK: Record<string, string> = {
  explain: 'Explain what the selected code or passage does and why.',
  line_by_line: 'Explain the selection line by line. Reference line numbers.',
  beginner: 'Explain the selection to an absolute beginner with an everyday analogy.',
  advanced: 'Give an advanced explanation: design rationale, complexity, edge cases.',
  why: 'Explain why this implementation exists: what problem it solves, alternatives, and trade-offs.',
  dependencies: 'Explain what this depends on and what depends on it, using the dependency evidence.',
  io: 'Explain the inputs, outputs, side effects and error cases of the selection.',
  example: 'Write a small, concrete usage example of the selection, then walk through it.',
  related: 'Identify related concepts and files the learner should understand alongside this.',
  practice: 'Write two practice questions (with hidden answers at the end) that test understanding of this selection.',
};

export class OrchestrationEngine {
  private runs = new Map<string, RunState>();

  constructor(private readonly d: EngineDeps) {
    // Executions interrupted by a crash or quit keep their partial outputs and are marked recoverable.
    d.db.prepare("UPDATE executions SET status = 'partial', error = COALESCE(error, 'Interrupted when SÉANCE closed; partial results kept.'), ended_at = ? WHERE status IN ('running','queued','awaiting_approval')").run(now());
  }

  // ------------------------------------------------------------------ public API

  async ask(input: AskInput): Promise<{ executionId: string; conversationId: string }> {
    const ws = this.d.workspace(input.workspaceId);
    const conversationId = this.ensureConversation(input);
    const id = newId('exec');
    const history = input.memoryEnabled ? this.history(conversationId) : [];
    const state: RunState = {
      id, input, ws, conversationId, controller: new AbortController(), plan: null, results: new Map(), tokensUsed: 0, approvals: new Map(),
      conditions: {}, retrievedHashes: new Map(), history,
    };
    this.runs.set(id, state);
    this.d.db.prepare('INSERT INTO executions (id, workspace_id, conversation_id, request, mode, status, started_at) VALUES (?,?,?,?,?,?,?)')
      .run(id, ws.id, conversationId, input.request, input.mode, 'running', now());
    this.d.db.prepare('INSERT INTO messages (id, conversation_id, role, agent_id, content, citations, execution_id, created_at) VALUES (?,?,?,?,?,?,?,?)')
      .run(newId('msg'), conversationId, 'user', null, input.selection ? `${input.request}\n\n> Selection: ${input.selection.relPath}:${input.selection.startLine}-${input.selection.endLine}` : input.request, '[]', id, now());
    this.d.db.prepare('UPDATE conversations SET updated_at = ? WHERE id = ?').run(now(), conversationId);
    const timeout = setTimeout(() => state.controller.abort(new SeanceError('timeout', 'Execution time limit reached')), this.d.settings().orchestration.executionTimeoutMs);
    void this.run(state).finally(() => { clearTimeout(timeout); this.runs.delete(id); });
    return { executionId: id, conversationId };
  }

  cancel(id: string): boolean {
    const r = this.runs.get(id);
    if (!r) return false;
    r.controller.abort(new SeanceError('cancelled', 'Cancelled by user'));
    for (const a of r.plan?.steps ?? []) {
      const agent = this.agentOrNull(a.agentId);
      if (agent && agent.runtimeId !== 'native') void this.d.runtimes.get(agent.runtimeId).cancel(id).catch(() => undefined);
    }
    for (const resolve of r.approvals.values()) resolve(false);
    return true;
  }

  approve(id: string, stepId: string, approved: boolean): boolean {
    const r = this.runs.get(id);
    const resolve = r?.approvals.get(stepId);
    if (!resolve) return false;
    resolve(approved);
    return true;
  }

  get(id: string): ExecutionSummary | null {
    const r = this.d.db.prepare('SELECT * FROM executions WHERE id = ?').get(id) as ExecRow | undefined;
    return r ? toSummary(r) : null;
  }

  list(workspaceId: string): ExecutionSummary[] {
    return (this.d.db.prepare('SELECT * FROM executions WHERE workspace_id = ? ORDER BY started_at DESC LIMIT 100').all(workspaceId) as ExecRow[]).map(toSummary);
  }

  events(id: string): ExecutionEvent[] {
    return (this.d.db.prepare('SELECT payload FROM execution_events WHERE execution_id = ? ORDER BY id').all(id) as Array<{ payload: string }>).map((r) => json<ExecutionEvent>(r.payload, null as never));
  }

  /** Whether an agent can run right now (deterministic agents always can). */
  usable(a: AgentConfig): boolean {
    if (!a.enabled) return false;
    if (a.deterministic) return true;
    if (a.runtimeId !== 'native') {
      try {
        const rc = this.d.runtimes.config(a.runtimeId);
        if (!rc.enabled) return false;
        return this.d.settings().essenceMode !== 'earthbound' || isLocalUrl(rc.baseUrl);
      } catch { return false; }
    }
    if (!a.providerId) return false;
    try {
      const p = this.d.providers.get(a.providerId);
      this.d.providers.assertAllowed(p, { agentId: a.id, workspaceId: null, executionId: null, files: [], purpose: '', explicit: true });
      return true;
    } catch { return false; }
  }

  // ------------------------------------------------------------------ planning

  private async plan(s: RunState): Promise<ExecutionPlan> {
    const all = this.d.agents.list().filter((a) => a.enabled);
    const hasFiles = !!(this.d.db.prepare('SELECT 1 FROM files WHERE workspace_id = ? AND status = ? LIMIT 1').get(s.ws.id, 'indexed'));
    const ctx: RouterContext = { agents: all, usable: (a) => this.usable(a), hasFiles, workspaceType: s.ws.type };
    const settings = this.d.settings();
    const mode: ExecutionMode = s.input.mode;

    if (mode === 'direct') {
      const id = s.input.agentIds[0];
      if (!id) throw new SeanceError('no_agent', 'Spirit Channel needs exactly one selected agent.');
      return routeDirect(this.d.agents.get(id));
    }
    if (mode === 'coven') {
      const selected = s.input.agentIds.map((id) => this.d.agents.get(id)).filter((a) => a.enabled);
      if (!selected.length) throw new SeanceError('no_agent', 'Select at least one enabled agent for a Coven Selection.');
      const plan = routeCoven(selected, s.input.request);
      if (!plan) throw new SeanceError('no_agent', 'None of the selected agents can run.');
      return plan;
    }
    if (mode === 'ritual') {
      const wf = s.input.workflowId ? this.d.loadWorkflow(s.input.workflowId) : null;
      if (!wf) throw new SeanceError('no_workflow', 'Choose a saved ritual to run.');
      const { plan, conditions } = routeWorkflow(wf, all);
      s.conditions = conditions;
      return plan;
    }
    if (mode === 'grand') {
      const sup = s.input.supervisorId ? this.d.agents.get(s.input.supervisorId) : all.find((a) => a.runtimeId !== 'native' && a.capabilities.includes('delegate'));
      if (!sup) throw new SeanceError('no_supervisor', 'Grand Séance needs a supervisor with delegation rights (for example a connected Hermes runtime).');
      if (settings.essenceMode !== 'netherworld' && !(sup.runtimeId !== 'native' && this.usable(sup))) {
        throw new SeanceError('essence_blocked', 'Autonomous Grand Séance with native agents requires Netherworld mode. Hermes may run it in any mode if its endpoint is allowed.');
      }
      if (sup.runtimeId !== 'native') return { steps: [{ id: 's1', agentId: sup.id, task: s.input.request, dependsOn: [] }], source: 'user', rationale: `Grand Séance: ${sup.name} plans and delegates within its own limits.` };
      // Native supervisor: one bounded planning pass (depth 1). Planned agents cannot spawn further agents.
      return this.fallbackPlan(s, ctx);
    }
    // guided
    const det = routeGuided(s.input, ctx);
    if (det) return det;
    return (await this.modelPlanAsync(s, all.filter((a) => this.usable(a)))) ?? this.defaultPlan(ctx);
  }

  private async modelPlanAsync(s: RunState, agents: AgentConfig[]): Promise<ExecutionPlan | null> {
    const settings = this.d.settings();
    const medium = agents.find((a) => a.capabilities.includes('supervise') && a.runtimeId === 'native');
    const providerId = settings.routingProviderId ?? medium?.providerId ?? null;
    if (!providerId || agents.length < 2) return null;
    const res = await planWithModel(this.d.providers, providerId, settings.routingProviderId ? null : medium?.modelId ?? null, s.input.request, agents, settings.orchestration.maxSteps, { workspaceId: s.ws.id, executionId: s.id }, s.controller.signal);
    s.tokensUsed += res.tokens;
    if (!res.plan) this.event(s, { type: 'step.failed', executionId: s.id, stepId: 'plan', agentId: 'medium', error: `Planner: ${res.error}. Using the default route.`, recoverable: true, ts: now() });
    return res.plan;
  }

  private async fallbackPlan(s: RunState, ctx: RouterContext): Promise<ExecutionPlan> {
    return (await this.modelPlanAsync(s, ctx.agents.filter((a) => this.usable(a)))) ?? this.defaultPlan(ctx);
  }

  private defaultPlan(ctx: RouterContext): ExecutionPlan {
    const pick = (cap: string) => ctx.agents.find((a) => a.capabilities.includes(cap as never) && ctx.usable(a));
    const chainIds = [ctx.hasFiles ? pick('explore') : undefined, pick('teach') ?? pick('explain'), ctx.hasFiles ? pick('verify') : undefined].filter((a): a is AgentConfig => !!a);
    if (!chainIds.length) throw new SeanceError('no_agent', 'No agent can answer: assign a model provider to the Oracle, or ask a search question the Wraith can answer offline.');
    const steps: PlanStep[] = chainIds.map((a, i) => ({ id: `s${i + 1}`, agentId: a.id, task: 'Answer the request', dependsOn: i ? [`s${i}`] : [] }));
    return { steps, source: 'deterministic', rationale: 'Default route: retrieve, explain, verify.' };
  }

  // ------------------------------------------------------------------ execution

  private async run(s: RunState): Promise<void> {
    let status: ExecutionStatus = 'completed';
    let answer = '';
    let citations: VerifiedCitation[] = [];
    try {
      this.event(s, { type: 'execution.started', executionId: s.id, mode: s.input.mode, request: s.input.request, ts: now() });
      const plan = await this.plan(s);
      const problem = validatePlan(plan);
      if (problem) throw new SeanceError('invalid_plan', problem);
      const max = this.d.settings().orchestration.maxSteps;
      if (plan.steps.length > max) plan.steps = plan.steps.slice(0, max);
      s.plan = plan;
      this.d.db.prepare('UPDATE executions SET plan = ? WHERE id = ?').run(JSON.stringify(plan), s.id);
      this.event(s, { type: 'plan.ready', executionId: s.id, plan, ts: now() });
      for (const st of plan.steps) this.event(s, { type: 'step.queued', executionId: s.id, stepId: st.id, agentId: st.agentId, task: st.task, ts: now() });

      await this.executeDag(s, plan);

      const outcome = this.finalAnswer(s, plan);
      answer = outcome.answer;
      citations = outcome.citations;
      const results = [...s.results.values()];
      if (s.controller.signal.aborted) status = answer ? 'partial' : 'cancelled';
      else if (results.some((r) => r.status === 'failed' || r.status === 'incomplete')) status = answer ? 'partial' : 'failed';
      if (!answer) {
        const errs = results.filter((r) => r.error).map((r) => `${r.agentName}: ${r.error}`);
        answer = errs.length ? `No answer could be produced.\n\n${errs.map((e) => `- ${e}`).join('\n')}` : 'No answer was produced.';
      }
    } catch (e) {
      const err = e as SeanceError;
      status = s.controller.signal.aborted ? 'cancelled' : 'failed';
      answer = `${err.message}`;
      this.event(s, { type: 'execution.failed', executionId: s.id, error: err.message, ts: now() });
    }
    const terminalAgent = s.plan ? this.terminalAgentId(s, s.plan) : null;
    this.d.db.prepare('INSERT INTO messages (id, conversation_id, role, agent_id, content, citations, execution_id, created_at) VALUES (?,?,?,?,?,?,?,?)')
      .run(newId('msg'), s.conversationId, 'assistant', terminalAgent, answer, JSON.stringify(citations), s.id, now());
    this.d.db.prepare('UPDATE executions SET status = ?, answer = ?, ended_at = ?, state = ? WHERE id = ?')
      .run(status, answer, now(), JSON.stringify({ tokensUsed: s.tokensUsed, steps: Object.fromEntries([...s.results].map(([k, v]) => [k, { status: v.status, output: truncate(v.output, 20_000), error: v.error ?? null }])) }), s.id);
    this.event(s, { type: 'execution.completed', executionId: s.id, status, answer, citations, ts: now() });
  }

  private async executeDag(s: RunState, plan: ExecutionPlan): Promise<void> {
    const pending = new Set(plan.steps.map((st) => st.id));
    const running = new Map<string, Promise<void>>();
    const limit = this.d.settings().orchestration.maxConcurrency;
    while (pending.size || running.size) {
      if (s.controller.signal.aborted) {
        for (const id of pending) s.results.set(id, { status: 'cancelled', output: '', refs: [], context: '', files: [], agentName: id, deterministic: true });
        pending.clear();
        await Promise.allSettled(running.values());
        break;
      }
      for (const id of [...pending]) {
        if (running.size >= limit) break;
        const st = plan.steps.find((x) => x.id === id)!;
        const depsDone = st.dependsOn.every((d) => s.results.has(d));
        if (!depsDone) continue;
        pending.delete(id);
        const p = this.runStep(s, st).finally(() => running.delete(id));
        running.set(id, p);
      }
      if (running.size) await Promise.race(running.values());
      else if (pending.size) {
        // Remaining steps can never become ready (dependency failed to register) — mark skipped.
        for (const id of pending) s.results.set(id, { status: 'skipped', output: '', refs: [], context: '', files: [], agentName: id, deterministic: true, error: 'Unmet dependency' });
        pending.clear();
      }
    }
  }

  private async runStep(s: RunState, st: PlanStep): Promise<void> {
    const t0 = now();
    const upstream = st.dependsOn.map((d) => s.results.get(d)).filter((r): r is StepResult => !!r);
    // Conditional branches from rituals.
    const cond = s.conditions[st.id];
    if (cond) {
      const src = s.results.get(cond.source)?.output ?? '';
      let matched = false;
      try { matched = new RegExp(cond.pattern, 'i').test(src); } catch { matched = src.toLowerCase().includes(cond.pattern.toLowerCase()); }
      if (matched !== (cond.branch === 'true')) {
        s.results.set(st.id, { status: 'skipped', output: '', refs: [], context: '', files: [], agentName: st.agentId, deterministic: true });
        this.event(s, { type: 'step.completed', executionId: s.id, stepId: st.id, agentId: st.agentId, output: `Skipped: condition "${cond.pattern}" was ${matched}.`, durationMs: 0, ts: now() });
        return;
      }
    }
    if (upstream.length && upstream.every((u) => u.status === 'skipped' || u.status === 'cancelled')) {
      s.results.set(st.id, { status: 'skipped', output: '', refs: [], context: '', files: [], agentName: st.agentId, deterministic: true });
      return;
    }
    if (st.kind === 'approval' || st.agentId === 'approval') {
      this.d.db.prepare("UPDATE executions SET status = 'awaiting_approval' WHERE id = ?").run(s.id);
      this.event(s, { type: 'approval.required', executionId: s.id, stepId: st.id, message: st.task, ts: now() });
      const ok = await new Promise<boolean>((resolve) => s.approvals.set(st.id, resolve));
      s.approvals.delete(st.id);
      this.d.db.prepare("UPDATE executions SET status = 'running' WHERE id = ?").run(s.id);
      const merged = this.merge(upstream);
      s.results.set(st.id, { ...merged, status: ok ? 'completed' : 'cancelled', agentName: 'Approval', deterministic: true });
      if (!ok) s.controller.abort(new SeanceError('cancelled', 'Approval declined'));
      return;
    }
    if (st.kind === 'output' || st.agentId === 'output') {
      s.results.set(st.id, { ...this.merge(upstream), status: 'completed', agentName: 'Output', deterministic: true });
      return;
    }

    const agent = this.agentOrNull(st.agentId);
    if (!agent) {
      this.fail(s, st, `Agent ${st.agentId} does not exist`, false);
      return;
    }
    this.event(s, { type: 'step.started', executionId: s.id, stepId: st.id, agentId: agent.id, task: st.task, ts: now() });
    try {
      if (!agent.enabled) throw new SeanceError('agent_disabled', `${agent.name} is disabled.`);
      let result: StepResult;
      if (agent.deterministic) result = await this.runDeterministic(s, st, agent, upstream);
      else result = await this.runModelAgent(s, st, agent, upstream);
      s.results.set(st.id, result);
      if (result.status === 'failed') {
        this.event(s, { type: 'step.failed', executionId: s.id, stepId: st.id, agentId: agent.id, error: result.error ?? 'failed', recoverable: true, ts: now() });
      } else {
        this.event(s, { type: 'step.completed', executionId: s.id, stepId: st.id, agentId: agent.id, output: truncate(result.output, 8000), durationMs: now() - t0, ts: now() });
      }
    } catch (e) {
      const err = e as SeanceError;
      this.fail(s, st, err.message, err.recoverable ?? true, agent.name);
    }
  }

  private fail(s: RunState, st: PlanStep, error: string, recoverable: boolean, agentName = st.agentId) {
    s.results.set(st.id, { status: s.controller.signal.aborted ? 'cancelled' : 'failed', output: '', refs: [], context: '', files: [], agentName, deterministic: false, error });
    this.event(s, { type: 'step.failed', executionId: s.id, stepId: st.id, agentId: st.agentId, error, recoverable, ts: now() });
  }

  private merge(upstream: StepResult[]): StepResult {
    return {
      status: 'completed', output: upstream.map((u) => u.output).filter(Boolean).join('\n\n'), refs: upstream.flatMap((u) => u.refs),
      context: upstream.map((u) => u.context).filter(Boolean).join('\n\n'), files: [...new Set(upstream.flatMap((u) => u.files))], agentName: 'merge', deterministic: true,
    };
  }

  // ------------------------------------------------------------------ deterministic agents

  private async runDeterministic(s: RunState, st: PlanStep, agent: AgentConfig, upstream: StepResult[]): Promise<StepResult> {
    const ws = s.ws;
    const toolCtx = { workspaceId: ws.id, root: ws.rootPath, agent, external: false, executionId: s.id };
    const tool = async (name: string, args: Record<string, unknown>) => {
      const t0 = Date.now();
      this.event(s, { type: 'tool.started', executionId: s.id, stepId: st.id, agentId: agent.id, tool: name, args: truncate(JSON.stringify(args), 200), ts: now() });
      try {
        const r = await this.d.tools.run(toolCtx, name, args);
        this.event(s, { type: 'tool.completed', executionId: s.id, stepId: st.id, agentId: agent.id, tool: name, ok: true, preview: truncate(r.output, 200), durationMs: Date.now() - t0, ts: now() });
        return r;
      } catch (e) {
        this.event(s, { type: 'tool.completed', executionId: s.id, stepId: st.id, agentId: agent.id, tool: name, ok: false, preview: (e as Error).message, durationMs: Date.now() - t0, ts: now() });
        return { output: '', refs: [] };
      }
    };

    if (agent.capabilities.includes('verify')) {
      const text = upstream.map((u) => u.output).join('\n\n');
      const refs = parseCitations(text);
      const verified = verifyCitations(this.d.db, ws.id, ws.rootPath, refs, s.retrievedHashes);
      const bad = verified.filter((v) => v.status !== 'verified');
      const uncited = text.trim() && !refs.length;
      const lines = [
        `Checked ${verified.length} citation(s): ${verified.length - bad.length} verified${bad.length ? `, ${bad.length} problem(s)` : ''}.`,
        ...bad.map((b) => `- ${citeTag(b)}: ${b.status.replace('_', ' ')}${b.note ? ` (${b.note})` : ''}`),
        uncited ? '- The answer contains no source citations; treat it as general knowledge, not as verified project fact.' : '',
        'Verification confirms that citations point to real, current locations. It does not prove the claims are correct.',
      ].filter(Boolean);
      return { status: 'completed', output: lines.join('\n'), refs: verified, context: '', files: [], agentName: agent.name, deterministic: true };
    }

    if (agent.capabilities.includes('memory')) {
      const mems = this.d.grimoire.search(ws.id, s.input.request, null, 6);
      const msgs = this.d.db.prepare(`SELECT m.content, m.created_at, c.title FROM messages m JOIN conversations c ON c.id = m.conversation_id
                                       WHERE c.workspace_id = ? AND m.role = 'assistant' AND m.conversation_id != ? AND m.content LIKE ? ORDER BY m.created_at DESC LIMIT 4`)
        .all(ws.id, s.conversationId, `%${s.input.request.split(/\s+/).filter((w) => w.length > 4).slice(0, 1)[0] ?? ''}%`) as Array<{ content: string; created_at: number; title: string }>;
      this.event(s, { type: 'tool.completed', executionId: s.id, stepId: st.id, agentId: agent.id, tool: 'search_project_memory', ok: true, preview: `${mems.length} memories, ${msgs.length} past answers`, durationMs: 0, ts: now() });
      const parts = [
        ...mems.map((m) => `### ${m.title}${m.stale ? ' (STALE: its sources changed)' : ''}\n_${m.type} · ${new Date(m.updatedAt).toLocaleDateString()} · ${m.verification}_\n\n${truncate(m.content, 1500)}`),
        ...msgs.map((m) => `### From "${m.title}" (${new Date(m.created_at).toLocaleDateString()})\n${truncate(m.content, 1000)}`),
      ];
      const output = parts.length ? parts.join('\n\n') : 'The Grimoire holds nothing relevant to this yet.';
      return { status: 'completed', output, refs: mems.flatMap((m) => m.sources), context: parts.length ? `Relevant memories:\n${output}` : '', files: [], agentName: agent.name, deterministic: true };
    }

    // Explorer: deterministic search, symbol lookup and dependency tracing.
    if (!ws.rootPath) return { status: 'completed', output: 'This workspace has no files to explore.', refs: [], context: '', files: [], agentName: agent.name, deterministic: true };
    const query = st.kind === 'retrieval' && st.task ? st.task : s.input.request;
    const budget = Math.min(6000, Math.floor(this.remaining(s) * 0.4));
    const sel = s.input.selection;
    const parts: string[] = [];
    const refs: SourceRef[] = [];
    if (s.input.action === 'dependencies' || (sel && /depend|import/i.test(query))) {
      if (sel) {
        const r = await tool('get_dependencies', { path: sel.relPath });
        parts.push(r.output);
        refs.push(...r.refs);
      }
    }
    const words = query.match(/[A-Za-z_][A-Za-z0-9_]{3,}/g) ?? [];
    const symbolish = words.filter((w) => /[a-z][A-Z]|_/.test(w) || /^[A-Z][a-z]+[A-Z]/.test(w)).slice(0, 3);
    for (const w of symbolish) {
      const r = await tool('find_symbol', { name: w, limit: 5 });
      if (r.refs.length) { parts.push(r.output); refs.push(...r.refs); }
    }
    this.event(s, { type: 'tool.started', executionId: s.id, stepId: st.id, agentId: agent.id, tool: 'retrieve_project_context', args: truncate(query, 160), ts: now() });
    const t0 = Date.now();
    const ctx = await this.d.search.context(ws.id, query, budget);
    this.event(s, { type: 'tool.completed', executionId: s.id, stepId: st.id, agentId: agent.id, tool: 'retrieve_project_context', ok: true, preview: `${ctx.refs.length} passages · ~${ctx.tokens} tokens (estimated)`, durationMs: Date.now() - t0, ts: now() });
    refs.push(...ctx.refs);
    for (const r of refs) { const h = this.d.tools.fileHash(ws.id, r.relPath); if (h) s.retrievedHashes.set(r.relPath, h); }
    if (refs.length) this.event(s, { type: 'evidence', executionId: s.id, stepId: st.id, agentId: agent.id, refs: dedupeRefs(refs).slice(0, 30), ts: now() });
    const evidenceList = dedupeRefs(ctx.refs).map((r) => `- ${citeTag(r)}`).join('\n');
    const output = [parts.join('\n\n'), ctx.refs.length ? `Relevant passages:\n${evidenceList}` : 'No matching passages were found in the indexed files.'].filter(Boolean).join('\n\n');
    return { status: 'completed', output, refs: dedupeRefs(refs), context: [parts.join('\n\n'), ctx.text].filter(Boolean).join('\n\n'), files: [...new Set(refs.map((r) => r.relPath))], agentName: agent.name, deterministic: true };
  }

  // ------------------------------------------------------------------ model-backed agents

  private remaining(s: RunState): number {
    return Math.max(0, this.d.settings().orchestration.requestTokenBudget - s.tokensUsed);
  }

  private async runModelAgent(s: RunState, st: PlanStep, agent: AgentConfig, upstream: StepResult[]): Promise<StepResult> {
    const ws = s.ws;
    const remaining = this.remaining(s);
    if (remaining < 500) throw new SeanceError('budget_exhausted', `Request token budget (${this.d.settings().orchestration.requestTokenBudget}) exhausted before ${agent.name} could run.`);
    if (agent.budget.maxCostUsd != null) {
      const spent = (this.d.db.prepare('SELECT COALESCE(SUM(cost_usd),0) c FROM usage WHERE execution_id = ? AND agent_id = ?').get(s.id, agent.id) as { c: number }).c;
      if (spent >= agent.budget.maxCostUsd) throw new SeanceError('budget_exhausted', `${agent.name} reached its cost budget.`);
    }

    // Context: upstream evidence if present, otherwise the selection, otherwise engine-level retrieval.
    let context = upstream.map((u) => u.context).filter(Boolean).join('\n\n');
    let files = [...new Set(upstream.flatMap((u) => u.files))];
    const sel = s.input.selection;
    if (sel) {
      const tag = citeTag({ relPath: sel.relPath, startLine: sel.startLine, endLine: sel.endLine });
      const enclosing = this.d.db.prepare(`SELECT s.kind, s.name, s.start_line, s.end_line FROM symbols s JOIN files f ON f.id = s.file_id
                                            WHERE f.workspace_id = ? AND f.rel_path = ? AND s.start_line <= ? AND s.end_line >= ? ORDER BY (s.end_line - s.start_line) LIMIT 1`)
        .get(ws.id, sel.relPath, sel.startLine, sel.endLine) as { kind: string; name: string; start_line: number; end_line: number } | undefined;
      context = `<<SOURCE ${tag} — user selection${enclosing ? ` inside ${enclosing.kind} ${enclosing.name} (lines ${enclosing.start_line}-${enclosing.end_line})` : ''}>>\n${numberLines(sel.text, sel.startLine)}\n<<END SOURCE>>${context ? `\n\n${context}` : ''}`;
      files = [...new Set([sel.relPath, ...files])];
      const h = this.d.tools.fileHash(ws.id, sel.relPath);
      if (h) s.retrievedHashes.set(sel.relPath, h);
    } else if (!context && ws.rootPath && agent.allowedTools.some((t) => t.startsWith('search') || t.startsWith('retrieve'))) {
      const c = await this.d.search.context(ws.id, s.input.request, Math.min(4000, Math.floor(remaining * 0.4)));
      context = c.text;
      files = c.refs.map((r) => r.relPath);
      for (const r of c.refs) { const h = this.d.tools.fileHash(ws.id, r.relPath); if (h) s.retrievedHashes.set(r.relPath, h); }
      if (c.refs.length) this.event(s, { type: 'evidence', executionId: s.id, stepId: st.id, agentId: agent.id, refs: c.refs, ts: now() });
    }
    if (agent.capabilities.includes('architecture') && ws.rootPath) {
      context = `${this.staticArchitecture(ws.id)}\n\n${context}`;
    }

    // Explanation cache for selections: same file hash + range + action + level + agent + model.
    const cacheKey = sel ? sha256([ws.id, sel.relPath, this.d.tools.fileHash(ws.id, sel.relPath), sel.startLine, sel.endLine, s.input.action, s.input.level, agent.id, agent.providerId, agent.modelId, s.input.request].join('|')) : null;
    if (cacheKey) {
      const hit = this.d.db.prepare('SELECT content FROM explanation_cache WHERE key = ?').get(cacheKey) as { content: string } | undefined;
      if (hit) {
        this.event(s, { type: 'tool.completed', executionId: s.id, stepId: st.id, agentId: agent.id, tool: 'explanation_cache', ok: true, preview: 'Reused a cached explanation for this unchanged selection (0 tokens).', durationMs: 0, ts: now() });
        this.event(s, { type: 'step.delta', executionId: s.id, stepId: st.id, agentId: agent.id, text: hit.content, ts: now() });
        return { status: 'completed', output: hit.content, refs: [], context, files, agentName: agent.name, deterministic: false };
      }
    }

    const runtime = this.d.runtimes.get(agent.runtimeId);
    if (agent.runtimeId !== 'native') {
      const health = await runtime.health();
      if (!health.ok) throw new SeanceError('runtime_unavailable', `${agent.name} runtime is unavailable: ${health.message}. You can switch this agent to the native runtime in the Summoning Forge.`);
      this.event(s, { type: 'tool.completed', executionId: s.id, stepId: st.id, agentId: agent.id, tool: 'runtime.health', ok: true, preview: health.message, durationMs: health.latencyMs ?? 0, ts: now() });
      this.d.onExternalStep?.(ws.id);
    }
    const task = s.input.action ? ACTION_TASK[s.input.action] ?? st.task : st.task;
    const signal = AbortSignal.any([s.controller.signal, AbortSignal.timeout(agent.budget.timeoutMs)]);
    const res = await runtime.execute({
      agent, workspaceId: ws.id, conversationId: s.conversationId, executionId: s.id, stepId: st.id, task, request: s.input.request, context, contextFiles: files,
      upstream: upstream.filter((u) => !u.deterministic && u.output).map((u) => ({ agentName: u.agentName, output: u.output })),
      history: s.history, level: s.input.level,
      toolCtx: { workspaceId: ws.id, root: ws.rootPath, agent, external: agent.runtimeId !== 'native', executionId: s.id },
      tokenBudget: remaining,
    }, (e) => this.onRuntimeEvent(s, st, agent, e), signal);

    if (res.status === 'failed') return { status: 'failed', output: res.output, refs: res.refs, context, files, agentName: agent.name, deterministic: false, error: res.error ?? 'Agent failed' };
    if (cacheKey && res.status === 'completed' && res.output.trim()) {
      this.d.db.prepare('INSERT OR REPLACE INTO explanation_cache (key, workspace_id, rel_path, file_hash, content, citations, created_at) VALUES (?,?,?,?,?,?,?)')
        .run(cacheKey, ws.id, sel!.relPath, this.d.tools.fileHash(ws.id, sel!.relPath) ?? '', res.output, '[]', now());
    }
    return { status: res.status === 'completed' ? 'completed' : res.status === 'cancelled' ? 'cancelled' : 'incomplete', output: res.output, refs: res.refs, context, files, agentName: agent.name, deterministic: false, error: res.status === 'incomplete' ? 'Stopped at a budget limit; partial result.' : undefined };
  }

  private onRuntimeEvent(s: RunState, st: PlanStep, agent: AgentConfig, e: RuntimeEvent) {
    const base = { executionId: s.id, stepId: st.id, agentId: agent.id, ts: now() };
    switch (e.type) {
      case 'delta': this.event(s, { ...base, type: 'step.delta', text: e.text }, false); break;
      case 'tool.started': this.event(s, { ...base, type: 'tool.started', tool: e.tool, args: e.args }); break;
      case 'tool.completed': this.event(s, { ...base, type: 'tool.completed', tool: e.tool, ok: e.ok, preview: e.preview, durationMs: e.durationMs }); break;
      case 'subagent.started': this.event(s, { ...base, type: 'subagent.started', childId: e.childId, task: e.task }); break;
      case 'subagent.completed': this.event(s, { ...base, type: 'subagent.completed', childId: e.childId, status: e.status, summary: e.summary }); break;
      case 'evidence': this.event(s, { ...base, type: 'evidence', refs: e.refs }); break;
      case 'usage':
        s.tokensUsed += e.inputTokens + e.outputTokens;
        this.event(s, { ...base, type: 'usage', providerId: e.providerId, model: e.model, inputTokens: e.inputTokens, outputTokens: e.outputTokens, costUsd: e.costUsd, estimated: e.estimated });
        break;
      case 'notice': this.event(s, { ...base, type: 'tool.completed', tool: 'notice', ok: true, preview: e.message, durationMs: 0 }); break;
      default: break;
    }
  }

  /** Verified (static) structure summary from the import graph, given to the Architect. */
  private staticArchitecture(workspaceId: string): string {
    const dirs = this.d.db.prepare(`SELECT CASE WHEN instr(rel_path, '/') > 0 THEN substr(rel_path, 1, instr(rel_path, '/') - 1) ELSE '.' END dir, COUNT(*) n, GROUP_CONCAT(DISTINCT language) langs
                                    FROM files WHERE workspace_id = ? AND status = 'indexed' GROUP BY dir ORDER BY n DESC LIMIT 20`).all(workspaceId) as Array<{ dir: string; n: number; langs: string | null }>;
    const hubs = this.d.db.prepare(`SELECT resolved_rel_path p, COUNT(DISTINCT file_id) n FROM imports WHERE workspace_id = ? AND resolved_rel_path IS NOT NULL GROUP BY p ORDER BY n DESC LIMIT 12`).all(workspaceId) as Array<{ p: string; n: number }>;
    const entry = this.d.db.prepare(`SELECT rel_path FROM files WHERE workspace_id = ? AND (rel_path LIKE '%main.%' OR rel_path LIKE '%index.%' OR rel_path LIKE '%app.%' OR rel_path LIKE '%__main__%' OR rel_path LIKE '%server.%') AND kind = 'code' LIMIT 8`).all(workspaceId) as Array<{ rel_path: string }>;
    const ext = this.d.db.prepare(`SELECT specifier, COUNT(*) n FROM imports WHERE workspace_id = ? AND resolved_rel_path IS NULL AND specifier NOT LIKE '.%' GROUP BY specifier ORDER BY n DESC LIMIT 15`).all(workspaceId) as Array<{ specifier: string; n: number }>;
    return [
      '<<STATIC ANALYSIS (verified from syntax trees and resolved imports)>>',
      `Top-level areas: ${dirs.map((d) => `${d.dir} (${d.n} files${d.langs ? `, ${d.langs}` : ''})`).join('; ')}`,
      `Most-imported internal files: ${hubs.map((h) => `${h.p} <- ${h.n} files`).join('; ') || 'none resolved'}`,
      `Likely entry points: ${entry.map((e) => e.rel_path).join(', ') || 'none detected'}`,
      `External dependencies: ${ext.map((e) => `${e.specifier} (${e.n})`).join(', ') || 'none'}`,
      '<<END STATIC ANALYSIS>>',
    ].join('\n');
  }

  // ------------------------------------------------------------------ results

  private terminalAgentId(s: RunState, plan: ExecutionPlan): string | null {
    const nonVerify = plan.steps.filter((st) => st.kind !== 'verify' && !this.agentOrNull(st.agentId)?.capabilities.includes('verify'));
    const done = nonVerify.filter((st) => s.results.get(st.id)?.status === 'completed' || s.results.get(st.id)?.status === 'incomplete');
    const model = done.filter((st) => !s.results.get(st.id)?.deterministic);
    return (model[model.length - 1] ?? done[done.length - 1])?.agentId ?? null;
  }

  private finalAnswer(s: RunState, plan: ExecutionPlan): { answer: string; citations: VerifiedCitation[] } {
    const isVerify = (st: PlanStep) => st.kind === 'verify' || !!this.agentOrNull(st.agentId)?.capabilities.includes('verify');
    const outputStep = plan.steps.find((st) => st.kind === 'output');
    let answer = '';
    if (outputStep) answer = s.results.get(outputStep.id)?.output ?? '';
    if (!answer) {
      // Terminal steps: nobody depends on them (ignoring verifiers).
      const dependedOn = new Set(plan.steps.filter((st) => !isVerify(st)).flatMap((st) => st.dependsOn));
      const terminals = plan.steps.filter((st) => !isVerify(st) && !dependedOn.has(st.id)).map((st) => ({ st, r: s.results.get(st.id) })).filter((x) => x.r && x.r.output && (x.r.status === 'completed' || x.r.status === 'incomplete'));
      if (terminals.length === 1) answer = terminals[0]!.r!.output;
      else if (terminals.length > 1) answer = terminals.map((x) => `## ${x.r!.agentName}\n\n${x.r!.output}`).join('\n\n');
      if (!answer) {
        const last = [...plan.steps].reverse().filter((st) => !isVerify(st)).map((st) => s.results.get(st.id)).find((r) => r?.output);
        answer = last?.output ?? '';
      }
    }
    const refs = parseCitations(answer);
    const citations = verifyCitations(this.d.db, s.ws.id, s.ws.rootPath, refs, s.retrievedHashes);
    const report = plan.steps.filter(isVerify).map((st) => s.results.get(st.id)).find((r) => r?.status === 'completed');
    if (report && answer) answer = `${answer}\n\n---\n**Sentinel:** ${report.output}`;
    return { answer, citations };
  }

  // ------------------------------------------------------------------ helpers

  private agentOrNull(id: string): AgentConfig | null {
    try { return this.d.agents.get(id); } catch { return null; }
  }

  private ensureConversation(input: AskInput): string {
    if (input.conversationId) {
      const exists = this.d.db.prepare('SELECT 1 FROM conversations WHERE id = ? AND workspace_id = ?').get(input.conversationId, input.workspaceId);
      if (exists) return input.conversationId;
    }
    const id = newId('conv');
    const title = truncate(input.request.replace(/\s+/g, ' '), 70);
    this.d.db.prepare('INSERT INTO conversations (id, workspace_id, title, mode, agent_ids, memory_enabled, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?)')
      .run(id, input.workspaceId, title, input.mode, JSON.stringify(input.agentIds), input.memoryEnabled ? 1 : 0, now(), now());
    return id;
  }

  private history(conversationId: string): ChatMessage[] {
    const rows = this.d.db.prepare('SELECT role, content FROM messages WHERE conversation_id = ? ORDER BY created_at DESC LIMIT 6').all(conversationId) as Array<{ role: 'user' | 'assistant'; content: string }>;
    return rows.reverse().map((r) => ({ role: r.role, content: truncate(r.content, 2000) }));
  }

  private event(s: RunState, e: ExecutionEvent, persist = true) {
    if (persist) this.d.db.prepare('INSERT INTO execution_events (execution_id, type, payload, ts) VALUES (?,?,?,?)').run(s.id, e.type, JSON.stringify(e), e.ts);
    this.d.emit(e);
  }
}

interface ExecRow { id: string; workspace_id: string; conversation_id: string | null; request: string; mode: ExecutionMode; plan: string | null; status: ExecutionStatus; answer: string | null; started_at: number; ended_at: number | null; error: string | null }
const toSummary = (r: ExecRow): ExecutionSummary => ({
  id: r.id, workspaceId: r.workspace_id, conversationId: r.conversation_id, request: r.request, mode: r.mode, status: r.status, plan: json(r.plan, null),
  answer: r.answer, startedAt: r.started_at, endedAt: r.ended_at, error: r.error,
});

function dedupeRefs(refs: SourceRef[]): SourceRef[] {
  const seen = new Set<string>();
  return refs.filter((r) => { const k = `${r.relPath}:${r.startLine ?? ''}-${r.endLine ?? ''}#${r.page ?? ''}`; if (seen.has(k)) return false; seen.add(k); return true; });
}
