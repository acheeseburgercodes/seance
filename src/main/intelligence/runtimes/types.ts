import type { AgentConfig, ExplanationLevel, RuntimeHealth, RuntimeType, SourceRef } from '@shared/types';
import type { ChatMessage } from '../providers/types';
import type { ToolContext } from '../tools/projectTools';

export interface RuntimeTask {
  agent: AgentConfig;
  workspaceId: string;
  conversationId: string | null;
  executionId: string;
  stepId: string;
  /** Agent-specific instruction for this step, produced by the orchestrator. */
  task: string;
  /** The user's original request. */
  request: string;
  /** Pre-retrieved evidence with citation tags, already budgeted. */
  context: string;
  contextFiles: string[];
  /** Outputs of upstream steps this step depends on. */
  upstream: Array<{ agentName: string; output: string }>;
  history: ChatMessage[];
  level: ExplanationLevel;
  toolCtx: ToolContext;
  tokenBudget: number;
}

export type RuntimeEvent =
  | { type: 'delta'; text: string }
  | { type: 'tool.started'; tool: string; args: string }
  | { type: 'tool.completed'; tool: string; ok: boolean; preview: string; durationMs: number }
  | { type: 'subagent.started'; childId: string; task: string }
  | { type: 'subagent.completed'; childId: string; status: string; summary: string }
  | { type: 'usage'; providerId: string; model: string; inputTokens: number; outputTokens: number; costUsd: number | null; estimated: boolean }
  | { type: 'evidence'; refs: SourceRef[] }
  | { type: 'notice'; message: string };

export interface RuntimeResult {
  output: string;
  refs: SourceRef[];
  status: 'completed' | 'incomplete' | 'failed' | 'cancelled';
  error?: string;
}

/** The standard contract every agent framework adapter implements. */
export interface AgentRuntime {
  readonly id: string;
  readonly type: RuntimeType;
  connect(): Promise<void>;
  disconnect(): Promise<void>;
  health(): Promise<RuntimeHealth>;
  capabilities(): Promise<Record<string, boolean>>;
  createSession(workspaceId: string, conversationId: string): Promise<string>;
  execute(task: RuntimeTask, emit: (e: RuntimeEvent) => void, signal: AbortSignal): Promise<RuntimeResult>;
  cancel(executionId: string): Promise<void>;
  getSession(sessionId: string): Promise<{ id: string; messages: number } | null>;
  dispose(): Promise<void>;
}

export const LEVEL_GUIDE: Record<ExplanationLevel, string> = {
  beginner: 'Assume no prior knowledge. Use plain words, one idea at a time, and a concrete everyday analogy. Define every term.',
  foundational: 'Assume basic familiarity. Build the core mental model and the vocabulary step by step.',
  intermediate: 'Assume working knowledge. Focus on how and why, trade-offs and common pitfalls.',
  advanced: 'Assume strong background. Be precise and dense; cover edge cases, complexity and design rationale.',
  mastery: 'Expert level. Discuss subtleties, alternative formulations, failure modes and connections to related theory.',
  exam: 'Exam-oriented: key definitions, standard results, typical question patterns, worked steps and common mark-losing mistakes.',
  research: 'Research-oriented: open problems, assumptions, limits of current understanding, and how to verify claims. Do not invent citations.',
};
