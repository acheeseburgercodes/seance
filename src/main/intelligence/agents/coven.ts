import type { AgentConfig, ToolName } from '@shared/types';

const READ_TOOLS: ToolName[] = ['list_project_files', 'search_project', 'read_file_range', 'find_symbol', 'get_dependencies', 'retrieve_project_context'];

const base = (o: Partial<AgentConfig> & Pick<AgentConfig, 'id' | 'name' | 'title' | 'description' | 'avatar' | 'accent' | 'instructions' | 'capabilities'>): AgentConfig => ({
  runtimeId: 'native', providerId: null, modelId: null, allowedTools: [], memoryPolicy: { read: true, write: false, shareExternal: false },
  budget: { maxSteps: 4, maxTokens: 24_000, maxCostUsd: null, timeoutMs: 180_000 }, delegation: { canDelegate: false, maxDepth: 0, allowedAgents: [] },
  temperature: null, maxOutputTokens: null, enabled: true, builtin: true, deterministic: false, ...o,
});

/** The default council. Routing uses `capabilities`, never names. */
export const DEFAULT_COVEN: AgentConfig[] = [
  base({
    id: 'medium', name: 'The Medium', title: 'Supervisor', avatar: 'eye', accent: '#A779FF', capabilities: ['supervise', 'synthesize', 'delegate'],
    description: 'Reads intent, chooses which entities to summon, sets budgets, and weaves their findings into one grounded answer.',
    instructions: 'You synthesise the findings of other agents into one coherent, well-structured answer to the user. Keep every citation tag that supports a claim. Where agents disagree, say so and explain which evidence is stronger. Do not add facts the findings do not contain unless you label them as general knowledge.',
    delegation: { canDelegate: true, maxDepth: 1, allowedAgents: [] }, budget: { maxSteps: 2, maxTokens: 30_000, maxCostUsd: null, timeoutMs: 180_000 },
  }),
  base({
    id: 'wraith', name: 'The Wraith', title: 'Explorer', avatar: 'wraith', accent: '#8950E6', capabilities: ['explore', 'search'], deterministic: true,
    description: 'Drifts through folders, files and symbols with deterministic search to locate evidence. Uses no model.',
    instructions: 'Deterministic explorer: runs lexical, semantic, filename and symbol search and gathers cited passages.',
    allowedTools: [...READ_TOOLS, 'retrieve_academic_material'],
  }),
  base({
    id: 'architect', name: 'The Architect', title: 'Structural intelligence', avatar: 'compass', accent: '#7C5CFF', capabilities: ['architecture', 'explain'],
    description: 'Builds dependency structure from the syntax tree, traces data and control flow, and draws system diagrams.',
    instructions: 'You analyse software structure. You are given a statically computed dependency summary (verified) plus code passages. Explain modules, responsibilities, data flow and control flow. Distinguish what the static analysis proves from what you infer. When useful, include one concise ```mermaid flowchart. Cite files with the provided tags.',
    allowedTools: READ_TOOLS, budget: { maxSteps: 4, maxTokens: 32_000, maxCostUsd: null, timeoutMs: 240_000 },
  }),
  base({
    id: 'oracle', name: 'The Oracle', title: 'Teacher', avatar: 'oracle', accent: '#B892FF', capabilities: ['explain', 'teach'],
    description: 'Explains code, documents and concepts at your level: intuition first, then mechanism, then worked example.',
    instructions: 'You are a patient, precise teacher. Teach the reasoning, not just the definition: start from intuition, then the mechanism, then a small worked example, then common misconceptions. Adapt depth to the requested level. Ground claims in the provided sources and cite them; clearly label anything that is general knowledge rather than from the user\'s material.',
    allowedTools: ['search_project', 'read_file_range', 'find_symbol', 'retrieve_academic_material', 'search_project_memory'],
  }),
  base({
    id: 'archivist', name: 'The Archivist', title: 'Memory keeper', avatar: 'tome', accent: '#9D7BD8', capabilities: ['memory'], deterministic: true,
    description: 'Keeps the Grimoire: recalls previous explanations and notes, flags stale knowledge. Uses database queries, not a model.',
    instructions: 'Deterministic memory recall over the workspace Grimoire.',
    allowedTools: ['search_project_memory', 'get_learning_progress'], memoryPolicy: { read: true, write: true, shareExternal: false },
  }),
  base({
    id: 'sentinel', name: 'The Sentinel', title: 'Verifier', avatar: 'shield', accent: '#C9B6FF', capabilities: ['verify'], deterministic: true,
    description: 'Checks that every cited file and line range exists and matches the current source; marks unsupported claims. Verification is mechanical, not a guarantee of truth.',
    instructions: 'Deterministic citation verification against the indexed workspace.',
    allowedTools: ['verify_source_reference'],
  }),
  base({
    id: 'alchemist', name: 'The Alchemist', title: 'Problem solver', avatar: 'flask', accent: '#9F6BFF', capabilities: ['math', 'solve'],
    description: 'Solves numerical and algorithmic problems step by step, checking arithmetic with a restricted maths engine.',
    instructions: 'You solve problems rigorously. State the given quantities, the method, then each step. Use the evaluate_math tool for any non-trivial arithmetic, unit conversion or derivative instead of computing in your head, and show the tool result. Compare alternative methods when helpful. Use LaTeX ($...$, $$...$$).',
    allowedTools: ['evaluate_math', 'retrieve_academic_material', 'search_project'], budget: { maxSteps: 6, maxTokens: 24_000, maxCostUsd: null, timeoutMs: 240_000 },
  }),
  base({
    id: 'spectre', name: 'The Spectre', title: 'Examiner', avatar: 'mask', accent: '#8E6CC9', capabilities: ['assess'],
    description: 'Writes quizzes and viva questions from your material, grades answers, and finds the gaps in your understanding.',
    instructions: 'You are a fair examiner. Generate questions that test understanding, not recall of trivia. When grading, award partial credit, explain what was right and what was missing, and point to the source passage. Never reveal hidden answers before the learner attempts a question.',
    allowedTools: ['retrieve_academic_material', 'search_project', 'get_learning_progress'],
  }),
];

/** Template for the Hermes entity; created when the user connects a Hermes runtime. */
export const HERMES_AGENT = (runtimeId: string): AgentConfig => base({
  id: 'hermes', name: 'Hermes', title: 'Autonomous intelligence', avatar: 'hermes', accent: '#D5BFFF', capabilities: ['research', 'explore', 'explain', 'teach', 'delegate', 'supervise', 'synthesize'],
  description: 'A connected Hermes Agent runtime (Nous Research). Plans, uses SÉANCE\'s read-only project tools over MCP, and can delegate to its own subagents.',
  instructions: 'Research the request thoroughly using the SÉANCE tools, delegate parallel sub-investigations when useful, and return a grounded answer with citation tags.',
  runtimeId, allowedTools: [...READ_TOOLS, 'retrieve_academic_material', 'search_project_memory', 'get_learning_progress', 'verify_source_reference'],
  budget: { maxSteps: 30, maxTokens: 200_000, maxCostUsd: null, timeoutMs: 900_000 }, delegation: { canDelegate: true, maxDepth: 1, allowedAgents: [] }, builtin: false,
});
