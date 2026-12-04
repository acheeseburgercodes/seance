// The complete IPC contract. Every renderer -> main call goes through one of these channels,
// and every input is validated against its schema in the main process before use.
import { z } from 'zod';
import {
  agentConfigSchema, askInputSchema, idSchema, levelSchema, memoryTypeSchema, providerInputSchema,
  runtimeInputSchema, settingsPatchSchema, sourceRefSchema, workflowSchema, workspaceTypeSchema,
} from './schemas';
import type {
  AgentConfig, AppSettings, Assessment, AttemptResult, Concept, Conversation, DisclosureRecord, ExecutionEvent,
  ExecutionSummary, FileRecord, Flashcard, GhostFinding, GraphEdge, GraphNode, HardwareProfile, IndexProgress, Message,
  MemoryRecord, ModelInfo, ModelRecommendation, OllamaStatus, ProviderConfig, ProviderHealth, PullProgress, Question,
  ResurrectionReport, RuntimeConfig, RuntimeHealth, SearchHit, SymbolRecord, UsageSummary, Workspace,
} from './types';
import type { WorkflowDef } from './schemas';
import type { HorrorState } from './horror/types';
import type { SolveResult } from './horror/mysteries';

const ws = z.object({ workspaceId: idSchema });
const wsPath = z.object({ workspaceId: idSchema, relPath: z.string().min(1).max(1024) });
const byId = z.object({ id: idSchema });
const none = z.undefined().or(z.object({}).strict());

export const ipcInputs = {
  'app.info': none,
  'app.hardware': none,
  'settings.get': none,
  'settings.update': settingsPatchSchema,

  'ws.list': none,
  'ws.create': z.object({
    name: z.string().min(1).max(80), type: workspaceTypeSchema, icon: z.string().max(40).default('sigil'),
    description: z.string().max(500).default(''), rootPath: z.string().max(1024).nullable().default(null),
    topic: z.string().max(200).nullable().default(null),
  }),
  'ws.update': z.object({ id: idSchema, name: z.string().min(1).max(80).optional(), icon: z.string().max(40).optional(), description: z.string().max(500).optional(), exclusions: z.array(z.string().max(200)).max(200).optional() }),
  'ws.delete': byId,
  'ws.open': byId,
  'ws.pickFolder': none,
  'ws.pickFiles': none,
  'ws.importFiles': z.object({ workspaceId: idSchema, paths: z.array(z.string().max(1024)).min(1).max(500) }),
  'ws.saveState': z.object({ workspaceId: idSchema, state: z.object({ openFile: z.string().max(1024).nullable(), line: z.number().int().nullable(), conversationId: idSchema.nullable(), conceptId: idSchema.nullable(), page: z.string().max(40) }) }),

  'files.list': ws,
  'files.read': wsPath,
  'files.symbols': z.object({ workspaceId: idSchema, relPath: z.string().max(1024).optional(), query: z.string().max(200).optional() }),
  'files.dependencies': wsPath,
  'files.bookmarks': ws,
  'files.bookmark': z.object({ workspaceId: idSchema, relPath: z.string().max(1024), line: z.number().int().positive().nullable(), label: z.string().max(120) }),
  'files.unbookmark': z.object({ id: z.number().int() }),

  'index.start': z.object({ workspaceId: idSchema, full: z.boolean().default(false) }),
  'index.pause': ws,
  'index.resume': ws,
  'index.cancel': ws,
  'index.status': ws,

  'search.query': z.object({ workspaceId: idSchema, query: z.string().min(1).max(500), limit: z.number().int().min(1).max(100).default(20) }),

  'providers.list': none,
  'providers.save': providerInputSchema,
  'providers.delete': byId,
  'providers.test': byId,
  'providers.models': byId,
  'providers.detectLocal': none,

  'ollama.status': none,
  'ollama.pull': z.object({ model: z.string().min(1).max(200).regex(/^[A-Za-z0-9._:\-/]+$/), confirmed: z.literal(true) }),
  'ollama.cancelPull': z.object({ model: z.string().max(200) }),
  'ollama.recommendations': none,

  'runtimes.list': none,
  'runtimes.save': runtimeInputSchema,
  'runtimes.delete': byId,
  'runtimes.test': byId,
  'runtimes.toolServerInfo': none,

  'agents.list': none,
  'agents.save': agentConfigSchema,
  'agents.delete': byId,
  'agents.duplicate': byId,
  'agents.test': z.object({ agentId: idSchema, prompt: z.string().min(1).max(4000) }),
  'agents.export': z.object({ ids: z.array(idSchema).max(100) }),
  'agents.import': none,
  'agents.resetBuiltins': none,

  'exec.ask': askInputSchema,
  'exec.cancel': byId,
  'exec.approve': z.object({ id: idSchema, stepId: z.string().max(40), approved: z.boolean() }),
  'exec.get': byId,
  'exec.list': ws,
  'exec.events': byId,

  'conv.list': ws,
  'conv.messages': byId,
  'conv.delete': byId,
  'conv.rename': z.object({ id: idSchema, title: z.string().min(1).max(120) }),

  'mem.search': z.object({ workspaceId: idSchema, query: z.string().max(500), type: memoryTypeSchema.nullable().default(null), limit: z.number().int().min(1).max(200).default(50) }),
  'mem.save': z.object({
    workspaceId: idSchema, type: memoryTypeSchema, title: z.string().min(1).max(200), content: z.string().min(1).max(100_000),
    sources: z.array(sourceRefSchema).max(50).default([]), concepts: z.array(z.string().max(120)).max(50).default([]),
    agentId: idSchema.nullable().default(null), executionId: idSchema.nullable().default(null),
  }),
  'mem.update': z.object({ id: idSchema, title: z.string().min(1).max(200).optional(), content: z.string().min(1).max(100_000).optional(), pinned: z.boolean().optional(), shareExternal: z.boolean().optional() }),
  'mem.delete': byId,
  'mem.export': ws,
  'mem.reset': z.object({ workspaceId: idSchema, confirm: z.literal(true) }),

  'concepts.list': ws,
  'concepts.generate': z.object({ workspaceId: idSchema, topic: z.string().min(1).max(200), level: levelSchema.default('intermediate') }),
  'concepts.add': z.object({ workspaceId: idSchema, name: z.string().min(1).max(120), summary: z.string().max(2000).default(''), parentId: idSchema.nullable().default(null) }),
  'concepts.viewed': byId,
  'concepts.next': ws,

  'assess.generate': z.object({
    workspaceId: idSchema, conceptIds: z.array(idSchema).max(20), topic: z.string().max(200).nullable().default(null), count: z.number().int().min(1).max(20).default(5),
    types: z.array(z.enum(['mcq', 'short', 'numerical', 'code_output', 'debugging', 'conceptual', 'long', 'viva'])).min(1).max(8),
    difficulty: z.number().int().min(1).max(5).default(2), fromDocuments: z.boolean().default(true),
  }),
  'assess.list': ws,
  'assess.questions': byId,
  'assess.answer': z.object({ questionId: idSchema, answer: z.string().min(1).max(20_000) }),
  'assess.hint': byId,
  'assess.mastery': ws,
  'cards.list': ws,
  'cards.generate': z.object({ workspaceId: idSchema, conceptId: idSchema.nullable(), topic: z.string().max(200).nullable().default(null), count: z.number().int().min(1).max(30).default(8) }),
  'cards.review': z.object({ id: idSchema, grade: z.enum(['again', 'hard', 'good', 'easy']) }),

  'graph.soulMap': z.object({ workspaceId: idSchema, include: z.array(z.enum(['files', 'symbols', 'concepts', 'notes', 'directories'])).default(['files', 'concepts', 'notes']) }),
  'graph.ghosts': ws,

  'res.report': ws,
  'usage.summary': none,
  'privacy.disclosures': z.object({ workspaceId: idSchema.nullable().default(null), limit: z.number().int().min(1).max(500).default(100) }),

  'wf.list': none,
  'wf.save': workflowSchema,
  'wf.delete': byId,
  'wf.validate': workflowSchema,

  'math.evaluate': z.object({ expression: z.string().min(1).max(2000) }),

  // The Haunting: isolated campaign state only.
  'horror.get': none,
  'horror.prefs': z.object({
    consented: z.boolean(), level: z.enum(['off', 'atmosphere', 'haunted', 'nightmare']), jumpScares: z.boolean(), audio: z.boolean(),
    spatialAudio: z.boolean(), flashing: z.boolean(), intensity: z.number().min(0).max(1),
  }).partial(),
  'horror.solve': z.object({ id: z.string().regex(/^[ivx]{1,4}$/), answer: z.string().max(200) }),
  'horror.scareShown': z.object({ id: z.enum(['reflection', 'corridor', 'static', 'knock']) }),
  'horror.ending': z.object({ ending: z.enum(['rest', 'stay']) }),
  'horror.reset': z.object({ confirm: z.literal(true) }),
} as const;

export type IpcChannel = keyof typeof ipcInputs;
export type IpcInput<C extends IpcChannel> = z.input<(typeof ipcInputs)[C]>;

export interface FileContent {
  relPath: string;
  kind: FileRecord['kind'];
  language: string | null;
  text: string | null;
  sections: Array<{ title: string | null; text: string; page: number | null; locator: string | null; startLine: number | null }>;
  limitation: string | null;
  imageDataUrl: string | null;
  truncated: boolean;
  hash: string | null;
}

export interface DependencyInfo {
  imports: Array<{ specifier: string; resolved: string | null }>;
  importedBy: string[];
  symbols: SymbolRecord[];
}

export interface ValidationIssue { nodeId: string | null; message: string; severity: 'error' | 'warning' }

export interface IpcOutputs {
  'app.info': { version: string; electron: string; platform: string; userData: string; demoDataPath: string | null };
  'app.hardware': HardwareProfile;
  'settings.get': AppSettings;
  'settings.update': AppSettings;
  'ws.list': Workspace[];
  'ws.create': Workspace;
  'ws.update': Workspace;
  'ws.delete': { ok: true };
  'ws.open': Workspace;
  'ws.pickFolder': string | null;
  'ws.pickFiles': string[];
  'ws.importFiles': { imported: number; rejected: Array<{ path: string; reason: string }> };
  'ws.saveState': { ok: true };
  'files.list': FileRecord[];
  'files.read': FileContent;
  'files.symbols': SymbolRecord[];
  'files.dependencies': DependencyInfo;
  'files.bookmarks': Array<{ id: number; relPath: string; line: number | null; label: string }>;
  'files.bookmark': { id: number };
  'files.unbookmark': { ok: true };
  'index.start': IndexProgress;
  'index.pause': IndexProgress;
  'index.resume': IndexProgress;
  'index.cancel': IndexProgress;
  'index.status': IndexProgress;
  'search.query': SearchHit[];
  'providers.list': ProviderConfig[];
  'providers.save': ProviderConfig;
  'providers.delete': { ok: true };
  'providers.test': ProviderHealth;
  'providers.models': ModelInfo[];
  'providers.detectLocal': Array<{ type: string; baseUrl: string; running: boolean; models: ModelInfo[] }>;
  'ollama.status': OllamaStatus;
  'ollama.pull': { started: true };
  'ollama.cancelPull': { ok: true };
  'ollama.recommendations': { hardware: HardwareProfile; recommendations: ModelRecommendation[] };
  'runtimes.list': RuntimeConfig[];
  'runtimes.save': RuntimeConfig;
  'runtimes.delete': { ok: true };
  'runtimes.test': RuntimeHealth;
  'runtimes.toolServerInfo': { running: boolean; url: string | null; tokenHint: string | null; hermesConfigSnippet: string | null; tools: string[] };
  'agents.list': AgentConfig[];
  'agents.save': AgentConfig;
  'agents.delete': { ok: true };
  'agents.duplicate': AgentConfig;
  'agents.test': { ok: boolean; output: string; latencyMs: number; tokens: number | null; error: string | null };
  'agents.export': { path: string | null };
  'agents.import': { imported: number; errors: string[] };
  'agents.resetBuiltins': AgentConfig[];
  'exec.ask': { executionId: string; conversationId: string };
  'exec.cancel': { ok: boolean };
  'exec.approve': { ok: boolean };
  'exec.get': ExecutionSummary | null;
  'exec.list': ExecutionSummary[];
  'exec.events': ExecutionEvent[];
  'conv.list': Conversation[];
  'conv.messages': Message[];
  'conv.delete': { ok: true };
  'conv.rename': { ok: true };
  'mem.search': MemoryRecord[];
  'mem.save': MemoryRecord;
  'mem.update': MemoryRecord;
  'mem.delete': { ok: true };
  'mem.export': { path: string | null };
  'mem.reset': { ok: true };
  'concepts.list': Concept[];
  'concepts.generate': Concept[];
  'concepts.add': Concept;
  'concepts.viewed': { ok: true };
  'concepts.next': { concept: Concept | null; reason: string };
  'assess.generate': Assessment;
  'assess.list': Assessment[];
  'assess.questions': Array<Question & { attempted: AttemptResult | null }>;
  'assess.answer': AttemptResult;
  'assess.hint': { hint: string | null };
  'assess.mastery': Array<{ conceptId: string; name: string; viewed: number; attempts: number; mastery: number; status: 'unseen' | 'viewed' | 'practising' | 'demonstrated' }>;
  'cards.list': Flashcard[];
  'cards.generate': Flashcard[];
  'cards.review': Flashcard;
  'graph.soulMap': { nodes: GraphNode[]; edges: GraphEdge[]; truncated: boolean };
  'graph.ghosts': GhostFinding[];
  'res.report': ResurrectionReport;
  'usage.summary': UsageSummary;
  'privacy.disclosures': DisclosureRecord[];
  'wf.list': Array<WorkflowDef & { id: string; updatedAt: number }>;
  'wf.save': WorkflowDef & { id: string; updatedAt: number };
  'wf.delete': { ok: true };
  'wf.validate': ValidationIssue[];
  'math.evaluate': { ok: boolean; result: string; latex: string | null; error: string | null };
  'horror.get': HorrorState;
  'horror.prefs': HorrorState;
  'horror.solve': SolveResult & { state: HorrorState };
  'horror.scareShown': HorrorState;
  'horror.ending': HorrorState;
  'horror.reset': HorrorState;
}

export interface IpcEvents {
  'exec.event': ExecutionEvent;
  'index.progress': IndexProgress;
  'ollama.pull': PullProgress;
  'files.changed': { workspaceId: string; relPaths: string[]; staleMemories: number };
}
export type IpcEventName = keyof IpcEvents;

export type IpcResult<T> = { ok: true; data: T } | { ok: false; error: { code: string; message: string } };

export { IPC_INVOKE, IPC_EVENT_PREFIX } from './ipcConstants';
