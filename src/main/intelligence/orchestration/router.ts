import type { AgentConfig, Capability, ExecutionPlan, PlanStep } from '@shared/types';
import type { AskInput, WorkflowDef } from '@shared/schemas';

export interface RouterContext {
  agents: AgentConfig[]; // enabled agents only
  usable: (a: AgentConfig) => boolean; // has a working runtime/provider (deterministic agents are always usable)
  hasFiles: boolean;
  workspaceType: string;
}

type Intent = 'selection' | 'architecture' | 'explore' | 'math' | 'assess' | 'recall' | 'research' | 'dependencies' | 'explain';

const RULES: Array<{ intent: Intent; re: RegExp }> = [
  { intent: 'recall', re: /\b(last time|previous(ly)?|earlier|remember|recall|what did (we|i)|where (did|was) i|resume|left off)\b/i },
  { intent: 'assess', re: /\b(quiz|viva|test me|examine me|practice questions?|exam questions?|flashcards?|mock (exam|test)|assess)\b/i },
  { intent: 'architecture', re: /\b(architecture|overall (design|structure)|system design|how is (this|the) (project|codebase|repo(sitory)?) (organi[sz]ed|structured)|module structure|high[- ]level overview|data flow|control flow)\b/i },
  { intent: 'dependencies', re: /\b(depend(s|encies|ency)|imports?|who (calls|uses)|what uses|call(ers|ed by))\b/i },
  { intent: 'math', re: /\b(solve|calculate|compute|evaluate|derive|derivation|integral|integrate|differentiate|derivative|equation|probability|matrix|eigen|fourier|laplace|limit of|prove)\b|[0-9]\s*[-+*/^=]\s*[0-9(]/i },
  { intent: 'research', re: /\b(research|investigate (deeply|thoroughly)|comprehensive (analysis|report)|deep dive|autonomous(ly)?)\b/i },
  { intent: 'explore', re: /^(find|where|locate|search|list|show me (all|every|the files)|which files?)\b|\bwhere (is|are|does)\b/i },
];

export function classify(input: Pick<AskInput, 'request' | 'action' | 'selection'>): Intent {
  if (input.action === 'dependencies') return 'dependencies';
  if (input.action === 'practice') return 'assess';
  if (input.selection || input.action) return 'selection';
  for (const r of RULES) if (r.re.test(input.request)) return r.intent;
  return 'explain';
}

const byCap = (ctx: RouterContext, cap: Capability, prefer?: string): AgentConfig | null => {
  const cands = ctx.agents.filter((a) => a.capabilities.includes(cap) && ctx.usable(a));
  return cands.find((a) => a.id === prefer) ?? cands.find((a) => a.builtin) ?? cands[0] ?? null;
};

/** Builds a chain plan from a list of agents in order; consecutive gatherers run in parallel. */
function chain(agents: Array<AgentConfig | null>, tasks: Record<string, string>, rationale: string): ExecutionPlan | null {
  const list = agents.filter((a): a is AgentConfig => !!a);
  const unique = list.filter((a, i) => list.findIndex((b) => b.id === a.id) === i);
  if (!unique.length) return null;
  const steps: PlanStep[] = [];
  const gatherers = unique.filter((a) => a.deterministic && !a.capabilities.includes('verify'));
  const thinkers = unique.filter((a) => !a.deterministic);
  const verifiers = unique.filter((a) => a.capabilities.includes('verify'));
  const gatherIds = gatherers.map((a, i) => { const id = `s${i + 1}`; steps.push({ id, agentId: a.id, task: tasks[a.id] ?? 'Gather evidence', dependsOn: [] }); return id; });
  let prev = gatherIds;
  for (const a of thinkers) {
    const id = `s${steps.length + 1}`;
    steps.push({ id, agentId: a.id, task: tasks[a.id] ?? 'Answer the request', dependsOn: prev });
    prev = [id];
  }
  for (const v of verifiers) {
    if (!thinkers.length) continue; // nothing to verify
    steps.push({ id: `s${steps.length + 1}`, agentId: v.id, task: 'Verify every citation in the answer', dependsOn: prev, kind: 'verify' });
  }
  return { steps, source: 'deterministic', rationale };
}

/**
 * Deterministic routing for clear intents. Returns null when the request is ambiguous enough to justify a
 * (cheap) model-generated plan. Never routes to an agent that is disabled or unusable.
 */
export function routeGuided(input: AskInput, ctx: RouterContext): ExecutionPlan | null {
  const intent = classify(input);
  const wraith = ctx.hasFiles ? byCap(ctx, 'explore') : null;
  const sentinel = ctx.hasFiles ? byCap(ctx, 'verify') : null;
  const teacher = byCap(ctx, 'teach');
  const t = (o: Record<string, string>) => o;
  switch (intent) {
    case 'selection': {
      // Cheapest path: the selection itself is the context. No exploration unless the action needs it.
      const needsContext = input.action === 'why' || input.action === 'related' || input.action === 'io';
      return chain([needsContext ? wraith : null, teacher, null], {}, `Explaining a selection${needsContext ? ' with surrounding evidence' : ''}: Oracle only, no wide search.`);
    }
    case 'dependencies':
      return chain([wraith, teacher], { [wraith?.id ?? '']: 'Collect statically resolved dependencies' }, 'Dependency question: static import graph plus a short explanation.');
    case 'architecture':
      return chain([wraith, byCap(ctx, 'architecture'), teacher, sentinel], t({}), 'Architecture question: explore, analyse structure, then teach.');
    case 'explore':
      return chain([wraith, teacher, sentinel], {}, 'Exploration request: deterministic search, then a short summary.');
    case 'math':
      return chain([ctx.hasFiles && ctx.workspaceType !== 'code' ? wraith : null, byCap(ctx, 'math') ?? teacher], {}, 'Mathematical problem: the Alchemist with a restricted maths engine.');
    case 'assess':
      return chain([wraith, byCap(ctx, 'assess'), teacher], {}, 'Assessment request: material retrieval, examiner, then teaching notes.');
    case 'recall':
      return chain([byCap(ctx, 'memory'), teacher], {}, 'Memory recall: the Archivist searches the Grimoire.');
    case 'research': {
      const hermes = ctx.agents.find((a) => a.runtimeId !== 'native' && a.capabilities.includes('research') && ctx.usable(a));
      if (hermes) return chain([wraith, hermes, sentinel], {}, 'Complex research: delegated to the connected Hermes runtime.');
      return null;
    }
    case 'explain':
    default:
      if (input.request.length > 280 || /\band\b.*\band\b.*\?/.test(input.request)) return null; // complex: let the planner decide
      return chain([wraith, teacher, sentinel], {}, 'General question: retrieve evidence, explain, verify citations.');
  }
}

/** Manual "Coven Selection": only the chosen agents, ordered gather -> analyse -> teach -> synthesise -> verify. */
export function routeCoven(selected: AgentConfig[], request: string): ExecutionPlan | null {
  const rank = (a: AgentConfig) => (a.deterministic && !a.capabilities.includes('verify') ? 0 : a.capabilities.includes('architecture') ? 1 : a.capabilities.includes('synthesize') ? 3 : a.capabilities.includes('verify') ? 4 : 2);
  const ordered = [...selected].sort((a, b) => rank(a) - rank(b));
  const plan = chain(ordered, {}, `Coven Selection: ${ordered.map((a) => a.name).join(', ')} only.`);
  if (!plan) return null;
  // Thinkers other than the synthesiser work in parallel on the gathered evidence; the synthesiser merges them.
  const synth = ordered.find((a) => a.capabilities.includes('synthesize') && !a.deterministic);
  const thinkerSteps = plan.steps.filter((s) => { const a = ordered.find((x) => x.id === s.agentId)!; return !a.deterministic && a !== synth; });
  if (synth && thinkerSteps.length > 1) {
    const gatherIds = plan.steps.filter((s) => ordered.find((x) => x.id === s.agentId)!.deterministic && s.kind !== 'verify').map((s) => s.id);
    for (const s of thinkerSteps) s.dependsOn = gatherIds;
    const synthStep = plan.steps.find((s) => s.agentId === synth.id)!;
    synthStep.dependsOn = thinkerSteps.map((s) => s.id);
    synthStep.task = `Synthesise the findings into one answer to: ${request}`;
  }
  return plan;
}

export function routeDirect(agent: AgentConfig): ExecutionPlan {
  return { steps: [{ id: 's1', agentId: agent.id, task: 'Answer the request directly', dependsOn: [] }], source: 'user', rationale: `Spirit Channel: ${agent.name} only.` };
}

/** Converts a Ritual Builder workflow into an executable plan (conditions become guarded steps). */
export function routeWorkflow(wf: WorkflowDef, agents: AgentConfig[]): { plan: ExecutionPlan; conditions: Record<string, { source: string; pattern: string; branch: 'true' | 'false' }> } {
  const deps = new Map<string, string[]>();
  for (const e of wf.edges) deps.set(e.target, [...(deps.get(e.target) ?? []), e.source]);
  const conditions: Record<string, { source: string; pattern: string; branch: 'true' | 'false' }> = {};
  const condNodes = new Map(wf.nodes.filter((n) => n.type === 'condition').map((n) => [n.id, n]));
  const steps: PlanStep[] = [];
  const kindAgent: Record<string, string> = { retrieval: 'wraith', memory: 'archivist', verify: 'sentinel' };
  for (const n of wf.nodes) {
    if (n.type === 'condition' || n.type === 'parallel') continue;
    let dependsOn: string[] = [];
    for (const d of deps.get(n.id) ?? []) {
      const cond = condNodes.get(d);
      if (cond) {
        const edge = wf.edges.find((e) => e.source === d && e.target === n.id);
        const upstream = deps.get(d) ?? [];
        dependsOn.push(...upstream);
        conditions[n.id] = { source: upstream[0] ?? '', pattern: cond.data.condition ?? '', branch: edge?.label ?? 'true' };
      } else if (wf.nodes.find((x) => x.id === d)?.type === 'parallel') {
        dependsOn.push(...(deps.get(d) ?? []));
      } else {
        dependsOn.push(d);
      }
    }
    dependsOn = [...new Set(dependsOn)];
    const agentId = n.type === 'agent' ? n.data.agentId ?? '' : n.type === 'output' ? 'output' : n.type === 'approval' ? 'approval' : kindAgent[n.type] ?? 'wraith';
    if (n.type === 'agent' && !agents.some((a) => a.id === agentId)) continue;
    steps.push({ id: n.id, agentId, task: n.data.task || n.data.query || n.data.label || n.type, dependsOn, kind: n.type === 'agent' ? 'agent' : (n.type as PlanStep['kind']) });
  }
  return { plan: { steps, source: 'workflow', rationale: `Ritual: ${wf.name}` }, conditions };
}

/** Topological validation: unknown deps and cycles are rejected. */
export function validatePlan(plan: ExecutionPlan): string | null {
  const ids = new Set(plan.steps.map((s) => s.id));
  if (ids.size !== plan.steps.length) return 'Duplicate step ids';
  for (const s of plan.steps) for (const d of s.dependsOn) if (!ids.has(d)) return `Step ${s.id} depends on unknown step ${d}`;
  const state = new Map<string, number>();
  const visit = (id: string): boolean => {
    if (state.get(id) === 1) return false;
    if (state.get(id) === 2) return true;
    state.set(id, 1);
    for (const d of plan.steps.find((s) => s.id === id)!.dependsOn) if (!visit(d)) return false;
    state.set(id, 2);
    return true;
  };
  for (const s of plan.steps) if (!visit(s.id)) return 'Plan contains a dependency cycle';
  return null;
}
