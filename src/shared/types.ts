// Core domain types shared by main, preload and renderer.
// Runtime validation lives in ./schemas.ts; these types are the static view.

export type WorkspaceType = 'code' | 'academic' | 'research' | 'concept' | 'general';

export interface Workspace {
  id: string;
  name: string;
  type: WorkspaceType;
  icon: string;
  description: string;
  rootPath: string | null;
  topic: string | null;
  exclusions: string[];
  createdAt: number;
  updatedAt: number;
  lastOpenedAt: number | null;
}

export type FileStatus = 'pending' | 'indexed' | 'unsupported' | 'skipped' | 'error';

export interface FileRecord {
  id: number;
  workspaceId: string;
  relPath: string;
  ext: string;
  kind: 'code' | 'document' | 'data' | 'image' | 'other';
  language: string | null;
  size: number;
  mtime: number;
  hash: string | null;
  status: FileStatus;
  limitation: string | null;
  indexedAt: number | null;
  symbolCount: number;
  chunkCount: number;
  explored: boolean;
}

export interface SymbolRecord {
  id: number;
  fileId: number;
  relPath: string;
  name: string;
  kind: string;
  startLine: number;
  endLine: number;
  parent: string | null;
  exported: boolean;
}

export interface SourceRef {
  relPath: string;
  startLine?: number;
  endLine?: number;
  page?: number;
  locator?: string;
  hash?: string;
}

export interface SearchHit {
  chunkId: number;
  fileId: number;
  relPath: string;
  title: string | null;
  snippet: string;
  startLine: number | null;
  endLine: number | null;
  page: number | null;
  locator: string | null;
  score: number;
  via: Array<'lexical' | 'semantic' | 'filename'>;
}

export interface IndexProgress {
  workspaceId: string;
  state: 'idle' | 'scanning' | 'indexing' | 'paused' | 'cancelled' | 'done' | 'error';
  stage: string;
  discovered: number;
  processed: number;
  indexed: number;
  unsupported: number;
  skipped: number;
  errors: number;
  currentFile: string | null;
  startedAt: number | null;
  finishedAt: number | null;
  message?: string;
}

// ---------------------------------------------------------------- providers

export type ProviderType =
  | 'openai'
  | 'anthropic'
  | 'gemini'
  | 'groq'
  | 'openrouter'
  | 'deepseek'
  | 'mistral'
  | 'openai-compatible'
  | 'ollama'
  | 'lmstudio'
  | 'llamacpp'
  | 'localai'
  | 'vllm';

export interface ProviderCapabilities {
  streaming: boolean;
  toolCalling: boolean;
  structuredOutput: boolean;
  multimodal: boolean;
  embeddings: boolean;
}

export interface RetryPolicy {
  maxRetries: number;
  baseDelayMs: number;
}

export interface ProviderConfig {
  id: string;
  type: ProviderType;
  name: string;
  baseUrl: string;
  defaultModel: string;
  embeddingModel: string | null;
  contextWindow: number;
  maxOutputTokens: number;
  temperature: number;
  timeoutMs: number;
  capabilities: ProviderCapabilities;
  maxConcurrency: number;
  requestsPerMinute: number | null;
  tokensPerMinute: number | null;
  retry: RetryPolicy;
  fallbackProviderId: string | null;
  /** True for providers whose calls may cost money. Derived from type, user-overridable for self-hosted endpoints. */
  paid: boolean;
  /** Price per 1M tokens in USD, if the user (or catalogue) supplied it. Estimates only. */
  pricing: { inputPerM: number; outputPerM: number } | null;
  budget: { dailyUsd: number | null; monthlyUsd: number | null; dailyTokens: number | null };
  enabled: boolean;
  hasCredential: boolean;
  createdAt: number;
}

export interface ModelInfo {
  id: string;
  name: string;
  contextWindow?: number;
  sizeBytes?: number;
  family?: string;
  parameterSize?: string;
  quantization?: string;
  modified?: string;
}

export interface ProviderHealth {
  providerId: string;
  ok: boolean;
  status: 'healthy' | 'auth_failed' | 'unreachable' | 'misconfigured' | 'model_missing' | 'rate_limited' | 'error';
  latencyMs: number | null;
  message: string;
  models: ModelInfo[];
  checkedAt: number;
}

// ---------------------------------------------------------------- runtimes

export type RuntimeType = 'native' | 'hermes' | 'external';

export interface RuntimeConfig {
  id: string;
  type: RuntimeType;
  name: string;
  /** Hermes: API server URL. External: endpoint base URL. Native: unused. */
  baseUrl: string;
  /** Hermes profile name (advertised model id), if more than one profile is served. */
  profile: string | null;
  enabled: boolean;
  hasCredential: boolean;
  timeoutMs: number;
  createdAt: number;
}

export interface RuntimeHealth {
  runtimeId: string;
  ok: boolean;
  status: 'healthy' | 'unreachable' | 'auth_failed' | 'incompatible' | 'error';
  version: string | null;
  latencyMs: number | null;
  capabilities: Record<string, boolean>;
  profiles: string[];
  message: string;
  checkedAt: number;
}

// ---------------------------------------------------------------- agents

export type Capability =
  | 'supervise'
  | 'explore'
  | 'search'
  | 'architecture'
  | 'explain'
  | 'teach'
  | 'memory'
  | 'verify'
  | 'math'
  | 'solve'
  | 'assess'
  | 'research'
  | 'delegate'
  | 'synthesize';

export type ToolName =
  | 'list_project_files'
  | 'search_project'
  | 'read_file_range'
  | 'find_symbol'
  | 'get_dependencies'
  | 'retrieve_project_context'
  | 'retrieve_academic_material'
  | 'search_project_memory'
  | 'save_learning_note'
  | 'get_learning_progress'
  | 'verify_source_reference'
  | 'evaluate_math';

export interface AgentConfig {
  id: string;
  name: string;
  title: string;
  description: string;
  avatar: string; // sigil glyph key
  accent: string; // hex colour
  instructions: string;
  capabilities: Capability[];
  runtimeId: string;
  providerId: string | null;
  modelId: string | null;
  allowedTools: ToolName[];
  memoryPolicy: { read: boolean; write: boolean; shareExternal: boolean };
  budget: { maxSteps: number; maxTokens: number; maxCostUsd: number | null; timeoutMs: number };
  delegation: { canDelegate: boolean; maxDepth: number; allowedAgents: string[] };
  temperature: number | null;
  maxOutputTokens: number | null;
  enabled: boolean;
  builtin: boolean;
  /** Deterministic agents execute without a model (Wraith search, Archivist recall, Sentinel checks). */
  deterministic: boolean;
}

// ---------------------------------------------------------------- orchestration

export type ExecutionMode = 'guided' | 'direct' | 'coven' | 'grand' | 'ritual';
export type EssenceMode = 'earthbound' | 'astral' | 'netherworld';

export interface PlanStep {
  id: string;
  agentId: string;
  task: string;
  dependsOn: string[];
  /** Optional per-step kind for ritual workflows. */
  kind?: 'agent' | 'retrieval' | 'memory' | 'verify' | 'approval' | 'output';
}

export interface ExecutionPlan {
  steps: PlanStep[];
  source: 'deterministic' | 'model' | 'user' | 'workflow';
  rationale: string;
}

export type ExecutionStatus = 'queued' | 'running' | 'completed' | 'failed' | 'cancelled' | 'partial' | 'awaiting_approval';

export type ExecutionEvent =
  | { type: 'execution.started'; executionId: string; mode: ExecutionMode; request: string; ts: number }
  | { type: 'plan.ready'; executionId: string; plan: ExecutionPlan; ts: number }
  | { type: 'step.queued'; executionId: string; stepId: string; agentId: string; task: string; ts: number }
  | { type: 'step.started'; executionId: string; stepId: string; agentId: string; task: string; ts: number }
  | { type: 'step.delta'; executionId: string; stepId: string; agentId: string; text: string; ts: number }
  | { type: 'tool.started'; executionId: string; stepId: string; agentId: string; tool: string; args: string; ts: number }
  | { type: 'tool.completed'; executionId: string; stepId: string; agentId: string; tool: string; ok: boolean; preview: string; durationMs: number; ts: number }
  | { type: 'evidence'; executionId: string; stepId: string; agentId: string; refs: SourceRef[]; ts: number }
  | { type: 'subagent.started'; executionId: string; stepId: string; agentId: string; childId: string; task: string; ts: number }
  | { type: 'subagent.completed'; executionId: string; stepId: string; agentId: string; childId: string; status: string; summary: string; ts: number }
  | { type: 'usage'; executionId: string; stepId: string; agentId: string; providerId: string; model: string; inputTokens: number; outputTokens: number; costUsd: number | null; estimated: boolean; ts: number }
  | { type: 'step.completed'; executionId: string; stepId: string; agentId: string; output: string; durationMs: number; ts: number }
  | { type: 'step.failed'; executionId: string; stepId: string; agentId: string; error: string; recoverable: boolean; ts: number }
  | { type: 'approval.required'; executionId: string; stepId: string; message: string; ts: number }
  | { type: 'execution.completed'; executionId: string; status: ExecutionStatus; answer: string; citations: VerifiedCitation[]; ts: number }
  | { type: 'execution.failed'; executionId: string; error: string; ts: number };

export interface VerifiedCitation extends SourceRef {
  status: 'verified' | 'stale' | 'missing_file' | 'out_of_range';
  note?: string;
}

export interface ExecutionSummary {
  id: string;
  workspaceId: string;
  conversationId: string | null;
  request: string;
  mode: ExecutionMode;
  status: ExecutionStatus;
  plan: ExecutionPlan | null;
  answer: string | null;
  startedAt: number;
  endedAt: number | null;
  error: string | null;
}

// ---------------------------------------------------------------- conversations

export interface Conversation {
  id: string;
  workspaceId: string;
  title: string;
  mode: ExecutionMode;
  agentIds: string[];
  memoryEnabled: boolean;
  createdAt: number;
  updatedAt: number;
}

export interface Message {
  id: string;
  conversationId: string;
  role: 'user' | 'assistant' | 'system';
  agentId: string | null;
  content: string;
  citations: VerifiedCitation[];
  executionId: string | null;
  createdAt: number;
}

// ---------------------------------------------------------------- memory

export type MemoryType = 'working' | 'semantic' | 'episodic' | 'learner' | 'procedural';

export interface MemoryRecord {
  id: string;
  workspaceId: string;
  type: MemoryType;
  title: string;
  content: string;
  sources: SourceRef[];
  concepts: string[];
  agentId: string | null;
  provenance: { providerId?: string; model?: string; runtime?: string } | null;
  verification: 'unverified' | 'verified' | 'partially_verified' | 'contradicted';
  stale: boolean;
  pinned: boolean;
  shareExternal: boolean;
  createdAt: number;
  updatedAt: number;
}

// ---------------------------------------------------------------- academic

export type ExplanationLevel =
  | 'beginner'
  | 'foundational'
  | 'intermediate'
  | 'advanced'
  | 'mastery'
  | 'exam'
  | 'research';

export interface Concept {
  id: string;
  workspaceId: string;
  name: string;
  summary: string;
  parentId: string | null;
  depth: number;
  ordinal: number;
  prerequisites: string[];
  origin: 'model' | 'user' | 'document';
  viewed: number;
  mastery: number; // 0..1, from assessments only
  attempts: number;
  lastStudiedAt: number | null;
}

export type QuestionType = 'mcq' | 'short' | 'numerical' | 'code_output' | 'debugging' | 'conceptual' | 'long' | 'viva';

export interface Question {
  id: string;
  assessmentId: string;
  conceptId: string | null;
  type: QuestionType;
  prompt: string;
  options: string[];
  hint: string | null;
  difficulty: 1 | 2 | 3 | 4 | 5;
  sources: SourceRef[];
  // answer and explanation are withheld from the renderer until attempted
}

export interface AttemptResult {
  questionId: string;
  correct: boolean;
  score: number; // 0..1
  feedback: string;
  explanation: string;
  expected: string;
  gradedBy: 'deterministic' | 'model';
}

export interface Assessment {
  id: string;
  workspaceId: string;
  title: string;
  conceptIds: string[];
  createdAt: number;
  questionCount: number;
  answered: number;
  averageScore: number | null;
}

export interface Flashcard {
  id: string;
  workspaceId: string;
  conceptId: string | null;
  front: string;
  back: string;
  dueAt: number;
  intervalDays: number;
  ease: number;
}

// ---------------------------------------------------------------- graph

export interface GraphNode {
  id: string;
  type: 'file' | 'symbol' | 'module' | 'concept' | 'note' | 'directory';
  label: string;
  group: string;
  ref?: SourceRef;
  meta?: Record<string, string | number | boolean>;
}

export interface GraphEdge {
  id: string;
  source: string;
  target: string;
  kind: 'imports' | 'contains' | 'prerequisite' | 'related' | 'references' | 'inferred';
  verified: boolean;
}

export interface GhostFinding {
  kind: 'unreferenced_file' | 'unused_symbol' | 'unexplored_module' | 'missing_docs' | 'circular_dependency' | 'stale_explanation' | 'broken_reference';
  confidence: 'confirmed' | 'heuristic';
  title: string;
  detail: string;
  refs: SourceRef[];
}

// ---------------------------------------------------------------- usage & privacy

export interface UsageSummary {
  today: { inputTokens: number; outputTokens: number; costUsd: number; requests: number; estimatedCost: boolean };
  month: { inputTokens: number; outputTokens: number; costUsd: number; requests: number; estimatedCost: boolean };
  byProvider: Array<{ providerId: string; name: string; requests: number; inputTokens: number; outputTokens: number; costUsd: number; failures: number; avgLatencyMs: number }>;
  byAgent: Array<{ agentId: string; requests: number; tokens: number }>;
}

export interface DisclosureRecord {
  id: number;
  ts: number;
  workspaceId: string | null;
  recipientType: 'provider' | 'runtime' | 'mcp';
  recipientId: string;
  recipientName: string;
  local: boolean;
  summary: string;
  files: string[];
  bytes: number;
}

// ---------------------------------------------------------------- settings

export interface AppSettings {
  essenceMode: EssenceMode;
  animationIntensity: number; // 0..1
  reducedMotion: boolean;
  lowPerformance: boolean;
  effects: { fog: boolean; particles: boolean; grain: boolean; glow: boolean; cursorParticles: boolean };
  audio: { ambient: boolean; ui: boolean; volume: number };
  startupCinematicSeen: boolean;
  skipStartupCinematic: boolean;
  defaultLevel: ExplanationLevel;
  defaultSupervisorId: string;
  routingProviderId: string | null;
  orchestration: { maxConcurrency: number; maxSteps: number; maxDelegationDepth: number; executionTimeoutMs: number; requestTokenBudget: number };
  budgets: { dailyUsd: number | null; monthlyUsd: number | null; dailyTokens: number | null };
  indexing: { maxFileSizeKb: number; maxFiles: number; ocr: boolean; embeddings: boolean };
  privacy: { telemetry: false; allowWebRetrieval: boolean; confirmCloudSend: boolean };
  hermesToolServer: { enabled: boolean; port: number };
  shortcuts: Record<string, string>;
  onboardingComplete: boolean;
}

export interface HardwareProfile {
  totalRamGb: number;
  freeRamGb: number;
  cpuModel: string;
  cpuCores: number;
  gpus: Array<{ name: string; vramGb: number | null }>;
  platform: string;
}

export interface ModelRecommendation {
  model: string;
  label: string;
  sizeGb: number;
  purpose: string;
  fits: 'comfortable' | 'tight' | 'too_large';
  reason: string;
}

export interface OllamaStatus {
  installed: boolean;
  installPath: string | null;
  running: boolean;
  version: string | null;
  baseUrl: string;
  models: ModelInfo[];
  message: string;
}

export interface PullProgress {
  model: string;
  status: string;
  completed: number | null;
  total: number | null;
  done: boolean;
  error?: string;
}

export interface ResurrectionReport {
  workspaceId: string;
  lastOpenedAt: number | null;
  changedFiles: Array<{ relPath: string; change: 'modified' | 'added' | 'deleted' }>;
  staleMemories: Array<{ id: string; title: string }>;
  lastConversation: { id: string; title: string; lastMessage: string | null } | null;
  lastConcept: { id: string; name: string } | null;
  lastOpenFile: string | null;
  recommendations: string[];
}
