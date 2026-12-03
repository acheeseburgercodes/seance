// Zod schemas: runtime validation at every trust boundary (IPC, model output, external agents).
import { z } from 'zod';

export const idSchema = z.string().min(1).max(128).regex(/^[A-Za-z0-9_\-:.]+$/);
const hex = z.string().regex(/^#[0-9a-fA-F]{6}$/);

export const workspaceTypeSchema = z.enum(['code', 'academic', 'research', 'concept', 'general']);
export const levelSchema = z.enum(['beginner', 'foundational', 'intermediate', 'advanced', 'mastery', 'exam', 'research']);
export const executionModeSchema = z.enum(['guided', 'direct', 'coven', 'grand', 'ritual']);
export const memoryTypeSchema = z.enum(['working', 'semantic', 'episodic', 'learner', 'procedural']);

export const providerTypeSchema = z.enum([
  'openai', 'anthropic', 'gemini', 'groq', 'openrouter', 'deepseek', 'mistral', 'openai-compatible',
  'ollama', 'lmstudio', 'llamacpp', 'localai', 'vllm',
]);

export const toolNameSchema = z.enum([
  'list_project_files', 'search_project', 'read_file_range', 'find_symbol', 'get_dependencies',
  'retrieve_project_context', 'retrieve_academic_material', 'search_project_memory', 'save_learning_note',
  'get_learning_progress', 'verify_source_reference', 'evaluate_math',
]);

export const capabilitySchema = z.enum([
  'supervise', 'explore', 'search', 'architecture', 'explain', 'teach', 'memory', 'verify', 'math', 'solve',
  'assess', 'research', 'delegate', 'synthesize',
]);

export const sourceRefSchema = z.object({
  relPath: z.string().min(1).max(1024),
  startLine: z.number().int().positive().optional(),
  endLine: z.number().int().positive().optional(),
  page: z.number().int().positive().optional(),
  locator: z.string().max(256).optional(),
  hash: z.string().max(128).optional(),
});

export const providerInputSchema = z.object({
  id: idSchema.optional(),
  type: providerTypeSchema,
  name: z.string().min(1).max(80),
  baseUrl: z.string().url().max(512),
  defaultModel: z.string().max(200).default(''),
  embeddingModel: z.string().max(200).nullable().default(null),
  contextWindow: z.number().int().min(512).max(10_000_000).default(8192),
  maxOutputTokens: z.number().int().min(16).max(1_000_000).default(1024),
  temperature: z.number().min(0).max(2).default(0.3),
  timeoutMs: z.number().int().min(1000).max(900_000).default(120_000),
  capabilities: z.object({
    streaming: z.boolean(), toolCalling: z.boolean(), structuredOutput: z.boolean(), multimodal: z.boolean(), embeddings: z.boolean(),
  }),
  maxConcurrency: z.number().int().min(1).max(64).default(2),
  requestsPerMinute: z.number().int().positive().nullable().default(null),
  tokensPerMinute: z.number().int().positive().nullable().default(null),
  retry: z.object({ maxRetries: z.number().int().min(0).max(5), baseDelayMs: z.number().int().min(100).max(30_000) }).default({ maxRetries: 2, baseDelayMs: 800 }),
  fallbackProviderId: idSchema.nullable().default(null),
  paid: z.boolean(),
  pricing: z.object({ inputPerM: z.number().min(0), outputPerM: z.number().min(0) }).nullable().default(null),
  budget: z.object({
    dailyUsd: z.number().min(0).nullable(), monthlyUsd: z.number().min(0).nullable(), dailyTokens: z.number().int().min(0).nullable(),
  }).default({ dailyUsd: null, monthlyUsd: null, dailyTokens: null }),
  enabled: z.boolean().default(true),
  /** Write-only. Never returned to the renderer. Empty string clears; undefined keeps. */
  apiKey: z.string().max(4096).optional(),
});

export const runtimeInputSchema = z.object({
  id: idSchema.optional(),
  type: z.enum(['hermes', 'external']),
  name: z.string().min(1).max(80),
  baseUrl: z.string().url().max(512),
  profile: z.string().max(120).nullable().default(null),
  enabled: z.boolean().default(true),
  timeoutMs: z.number().int().min(1000).max(3_600_000).default(600_000),
  apiKey: z.string().max(4096).optional(),
});

export const agentConfigSchema = z.object({
  id: idSchema,
  name: z.string().min(1).max(60),
  title: z.string().max(80),
  description: z.string().max(1000),
  avatar: z.string().max(40),
  accent: hex,
  instructions: z.string().max(20_000),
  capabilities: z.array(capabilitySchema).max(20),
  runtimeId: idSchema,
  providerId: idSchema.nullable(),
  modelId: z.string().max(200).nullable(),
  allowedTools: z.array(toolNameSchema).max(20),
  memoryPolicy: z.object({ read: z.boolean(), write: z.boolean(), shareExternal: z.boolean() }),
  budget: z.object({
    maxSteps: z.number().int().min(1).max(50),
    maxTokens: z.number().int().min(100).max(2_000_000),
    maxCostUsd: z.number().min(0).nullable(),
    timeoutMs: z.number().int().min(1000).max(3_600_000),
  }),
  delegation: z.object({ canDelegate: z.boolean(), maxDepth: z.number().int().min(0).max(3), allowedAgents: z.array(idSchema).max(30) }),
  temperature: z.number().min(0).max(2).nullable(),
  maxOutputTokens: z.number().int().min(16).max(1_000_000).nullable(),
  enabled: z.boolean(),
  builtin: z.boolean(),
  deterministic: z.boolean(),
});

/** Portable agent export: never contains credentials or provider identifiers. */
export const agentExportSchema = z.object({
  format: z.literal('seance.agent/1'),
  agents: z.array(agentConfigSchema.omit({ providerId: true }).extend({ providerId: z.null().optional() })).max(100),
});

export const planStepSchema = z.object({
  id: z.string().min(1).max(40),
  agentId: idSchema,
  task: z.string().min(1).max(2000),
  dependsOn: z.array(z.string().max(40)).max(20).default([]),
  kind: z.enum(['agent', 'retrieval', 'memory', 'verify', 'approval', 'output']).optional(),
});

/** Shape a routing model must return. Validated, then checked against capabilities and user restrictions. */
export const modelPlanSchema = z.object({
  rationale: z.string().max(1000).default(''),
  steps: z.array(planStepSchema).min(1).max(12),
});

export const workflowNodeSchema = z.object({
  id: z.string().min(1).max(40),
  type: z.enum(['agent', 'retrieval', 'condition', 'parallel', 'memory', 'verify', 'approval', 'output']),
  position: z.object({ x: z.number(), y: z.number() }),
  data: z.object({
    label: z.string().max(80).default(''),
    agentId: idSchema.optional(),
    task: z.string().max(2000).optional(),
    condition: z.string().max(200).optional(),
    query: z.string().max(500).optional(),
  }),
});
export const workflowEdgeSchema = z.object({
  id: z.string().min(1).max(80),
  source: z.string().min(1).max(40),
  target: z.string().min(1).max(40),
  label: z.enum(['true', 'false']).optional(),
});
export const workflowSchema = z.object({
  id: idSchema.optional(),
  name: z.string().min(1).max(80),
  description: z.string().max(500).default(''),
  nodes: z.array(workflowNodeSchema).max(60),
  edges: z.array(workflowEdgeSchema).max(200),
});
export type WorkflowDef = z.infer<typeof workflowSchema>;

export const settingsPatchSchema = z.object({
  essenceMode: z.enum(['earthbound', 'astral', 'netherworld']).optional(),
  animationIntensity: z.number().min(0).max(1).optional(),
  reducedMotion: z.boolean().optional(),
  lowPerformance: z.boolean().optional(),
  effects: z.object({ fog: z.boolean(), particles: z.boolean(), grain: z.boolean(), glow: z.boolean(), cursorParticles: z.boolean() }).partial().optional(),
  audio: z.object({ ambient: z.boolean(), ui: z.boolean(), volume: z.number().min(0).max(1) }).partial().optional(),
  startupCinematicSeen: z.boolean().optional(),
  skipStartupCinematic: z.boolean().optional(),
  defaultLevel: levelSchema.optional(),
  defaultSupervisorId: idSchema.optional(),
  routingProviderId: idSchema.nullable().optional(),
  orchestration: z.object({
    maxConcurrency: z.number().int().min(1).max(8), maxSteps: z.number().int().min(1).max(24),
    maxDelegationDepth: z.number().int().min(0).max(3), executionTimeoutMs: z.number().int().min(5000).max(3_600_000),
    requestTokenBudget: z.number().int().min(500).max(5_000_000),
  }).partial().optional(),
  budgets: z.object({ dailyUsd: z.number().min(0).nullable(), monthlyUsd: z.number().min(0).nullable(), dailyTokens: z.number().int().min(0).nullable() }).partial().optional(),
  indexing: z.object({ maxFileSizeKb: z.number().int().min(16).max(204_800), maxFiles: z.number().int().min(10).max(200_000), ocr: z.boolean(), embeddings: z.boolean() }).partial().optional(),
  privacy: z.object({ allowWebRetrieval: z.boolean(), confirmCloudSend: z.boolean() }).partial().optional(),
  hermesToolServer: z.object({ enabled: z.boolean(), port: z.number().int().min(1024).max(65535) }).partial().optional(),
  shortcuts: z.record(z.string().max(40), z.string().max(40)).optional(),
  onboardingComplete: z.boolean().optional(),
});

export const askInputSchema = z.object({
  workspaceId: idSchema,
  conversationId: idSchema.nullable(),
  request: z.string().min(1).max(20_000),
  mode: executionModeSchema,
  agentIds: z.array(idSchema).max(20).default([]),
  supervisorId: idSchema.nullable().default(null),
  workflowId: idSchema.nullable().default(null),
  level: levelSchema.default('intermediate'),
  memoryEnabled: z.boolean().default(true),
  selection: z.object({
    relPath: z.string().max(1024),
    startLine: z.number().int().positive(),
    endLine: z.number().int().positive(),
    text: z.string().max(60_000),
  }).nullable().default(null),
  action: z.enum([
    'explain', 'line_by_line', 'beginner', 'advanced', 'why', 'dependencies', 'io', 'example', 'related', 'practice',
  ]).nullable().default(null),
});
export type AskInput = z.infer<typeof askInputSchema>;
