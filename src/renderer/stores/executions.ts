import { create } from 'zustand';
import type { ExecutionEvent, ExecutionPlan, ExecutionStatus, SourceRef, VerifiedCitation } from '@shared/types';

export type StepState = 'dormant' | 'queued' | 'active' | 'completed' | 'failed';

export interface StepView {
  id: string;
  agentId: string;
  task: string;
  state: StepState;
  text: string;
  error: string | null;
  startedAt: number | null;
  endedAt: number | null;
  tools: Array<{ tool: string; args?: string; preview?: string; ok?: boolean; durationMs?: number; ts: number; done: boolean }>;
  subagents: Array<{ childId: string; task: string; status: string | null; summary: string | null }>;
  evidence: SourceRef[];
  tokens: { input: number; output: number; cost: number | null; estimated: boolean };
}

export interface ExecutionView {
  id: string;
  request: string;
  mode: string;
  status: ExecutionStatus | 'running';
  plan: ExecutionPlan | null;
  steps: Record<string, StepView>;
  timeline: ExecutionEvent[];
  answer: string | null;
  citations: VerifiedCitation[];
  error: string | null;
  approval: { stepId: string; message: string } | null;
  startedAt: number;
  endedAt: number | null;
  tokens: { input: number; output: number; cost: number; estimated: boolean; unknownCost: boolean };
}

interface ExecState {
  byId: Record<string, ExecutionView>;
  latest: string | null;
  /** executionId -> conversationId, so any panel showing a conversation can follow its runs. */
  conv: Record<string, string>;
  /** Bumps whenever an execution completes; panels refetch messages on change. */
  completedTick: number;
  track: (executionId: string, conversationId: string) => void;
  apply: (e: ExecutionEvent) => void;
  load: (id: string, events: ExecutionEvent[]) => void;
}

const blankStep = (id: string, agentId: string, task: string): StepView => ({
  id, agentId, task, state: 'queued', text: '', error: null, startedAt: null, endedAt: null, tools: [], subagents: [], evidence: [], tokens: { input: 0, output: 0, cost: 0, estimated: false },
});

function reduce(v: ExecutionView | undefined, e: ExecutionEvent): ExecutionView | undefined {
  if (e.type === 'execution.started') {
    return { id: e.executionId, request: e.request, mode: e.mode, status: 'running', plan: null, steps: {}, timeline: [e], answer: null, citations: [], error: null, approval: null, startedAt: e.ts, endedAt: null, tokens: { input: 0, output: 0, cost: 0, estimated: false, unknownCost: false } };
  }
  if (!v) return v;
  const next: ExecutionView = { ...v, steps: { ...v.steps }, timeline: e.type === 'step.delta' ? v.timeline : [...v.timeline, e].slice(-400) };
  const step = 'stepId' in e ? next.steps[e.stepId] : undefined;
  const upd = (patch: Partial<StepView>) => { if ('stepId' in e && next.steps[e.stepId]) next.steps[e.stepId] = { ...next.steps[e.stepId]!, ...patch }; };
  switch (e.type) {
    case 'plan.ready': next.plan = e.plan; for (const s of e.plan.steps) next.steps[s.id] = next.steps[s.id] ?? blankStep(s.id, s.agentId, s.task); break;
    case 'step.queued': next.steps[e.stepId] = next.steps[e.stepId] ?? blankStep(e.stepId, e.agentId, e.task); break;
    case 'step.started': next.steps[e.stepId] = { ...(step ?? blankStep(e.stepId, e.agentId, e.task)), state: 'active', startedAt: e.ts, task: e.task }; break;
    case 'step.delta': upd({ text: (step?.text ?? '') + e.text }); break;
    case 'tool.started': upd({ tools: [...(step?.tools ?? []), { tool: e.tool, args: e.args, ts: e.ts, done: false }] }); break;
    case 'tool.completed': {
      const tools = [...(step?.tools ?? [])];
      const i = tools.findIndex((t) => t.tool === e.tool && !t.done);
      const entry = { tool: e.tool, preview: e.preview, ok: e.ok, durationMs: e.durationMs, ts: e.ts, done: true };
      if (i >= 0) tools[i] = { ...tools[i]!, ...entry }; else tools.push(entry);
      upd({ tools });
      break;
    }
    case 'evidence': upd({ evidence: [...(step?.evidence ?? []), ...e.refs].slice(0, 60) }); break;
    case 'subagent.started': upd({ subagents: [...(step?.subagents ?? []), { childId: e.childId, task: e.task, status: null, summary: null }] }); break;
    case 'subagent.completed': upd({ subagents: (step?.subagents ?? []).map((sa) => (sa.childId === e.childId ? { ...sa, status: e.status, summary: e.summary } : sa)) }); break;
    case 'usage':
      upd({ tokens: { input: (step?.tokens.input ?? 0) + e.inputTokens, output: (step?.tokens.output ?? 0) + e.outputTokens, cost: e.costUsd == null ? null : (step?.tokens.cost ?? 0) + e.costUsd, estimated: e.estimated || !!step?.tokens.estimated } });
      next.tokens = { input: v.tokens.input + e.inputTokens, output: v.tokens.output + e.outputTokens, cost: v.tokens.cost + (e.costUsd ?? 0), estimated: v.tokens.estimated || e.estimated, unknownCost: v.tokens.unknownCost || e.costUsd == null };
      break;
    case 'step.completed': upd({ state: 'completed', endedAt: e.ts, text: step?.text || e.output }); break;
    case 'step.failed': if (next.steps[e.stepId]) upd({ state: 'failed', error: e.error, endedAt: e.ts }); else next.error = e.error; break;
    case 'approval.required': next.approval = { stepId: e.stepId, message: e.message }; break;
    case 'execution.completed':
      next.status = e.status; next.answer = e.answer; next.citations = e.citations; next.endedAt = e.ts; next.approval = null;
      for (const s of Object.values(next.steps)) if (s.state === 'queued' || s.state === 'active') next.steps[s.id] = { ...s, state: e.status === 'completed' ? 'completed' : 'dormant' };
      break;
    case 'execution.failed': next.error = e.error; break;
    default: break;
  }
  return next;
}

export const useExec = create<ExecState>((set) => ({
  byId: {},
  latest: null,
  conv: {},
  completedTick: 0,
  track: (executionId, conversationId) => set((s) => ({ conv: { ...s.conv, [executionId]: conversationId } })),
  apply: (e) => set((s) => {
    const v = reduce(s.byId[e.executionId], e);
    if (!v) return s;
    return {
      byId: { ...s.byId, [e.executionId]: v },
      latest: e.type === 'execution.started' ? e.executionId : s.latest,
      completedTick: e.type === 'execution.completed' ? s.completedTick + 1 : s.completedTick,
    };
  }),
  load: (id, events) => set((s) => {
    let v: ExecutionView | undefined;
    for (const e of events) v = reduce(v, e);
    return v ? { byId: { ...s.byId, [id]: v } } : s;
  }),
}));
