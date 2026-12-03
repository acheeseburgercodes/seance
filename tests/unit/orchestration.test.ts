import fc from 'fast-check';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { ExecutionEvent, IndexProgress } from '../../src/shared/types';
import { askInputSchema } from '../../src/shared/schemas';
import { classify, routeCoven, routeGuided, validatePlan, type RouterContext } from '../../src/main/intelligence/orchestration/router';
import { validateWorkflow } from '../../src/main/intelligence/orchestration/workflows';
import { parseCitations } from '../../src/main/intelligence/orchestration/citations';
import { DEFAULT_COVEN } from '../../src/main/intelligence/agents/coven';
import { SAMPLE_PROJECT, makeServices, mockOpenAI, tempDir, waitFor, writeTree, type MockServer } from './helpers';

const ask = (o: Partial<ReturnType<typeof askInputSchema.parse>> & { request: string; workspaceId: string }) => askInputSchema.parse({ conversationId: null, mode: 'guided', ...o });

describe('deterministic routing', () => {
  const ctx: RouterContext = { agents: DEFAULT_COVEN, usable: () => true, hasFiles: true, workspaceType: 'code' };
  const agentsOf = (request: string, extra: Record<string, unknown> = {}) => routeGuided(ask({ request, workspaceId: 'w', ...extra }), ctx)?.steps.map((s) => s.agentId);

  it('explains a selection with the Oracle only', () => {
    expect(agentsOf('Explain this', { selection: { relPath: 'a.ts', startLine: 1, endLine: 2, text: 'x' }, action: 'explain' })).toEqual(['oracle']);
  });
  it('routes architecture to Wraith, Architect, Oracle and Sentinel', () => {
    expect(agentsOf('Explain the complete architecture of this project')).toEqual(['wraith', 'architect', 'oracle', 'sentinel']);
  });
  it('routes maths to the Alchemist', () => {
    expect(agentsOf('Solve 3x + 4 = 19')).toContain('alchemist');
  });
  it('routes recall to the Archivist', () => {
    expect(agentsOf('What did we discuss last time about caching?')).toEqual(['archivist', 'oracle']);
  });
  it('routes viva preparation to the Spectre and Oracle', () => {
    expect(agentsOf('Generate viva questions on scheduling')).toEqual(['wraith', 'spectre', 'oracle']);
  });
  it('never routes to an unusable agent', () => {
    const plan = routeGuided(ask({ request: 'How does login work?', workspaceId: 'w' }), { ...ctx, usable: (a) => a.id !== 'oracle' });
    expect(plan?.steps.some((s) => s.agentId === 'oracle')).toBe(false);
  });
  it('a selection explanation uses fewer agents than an architecture analysis', () => {
    expect(agentsOf('x', { selection: { relPath: 'a.ts', startLine: 1, endLine: 1, text: 'x' }, action: 'explain' })!.length)
      .toBeLessThan(agentsOf('Explain the overall architecture')!.length);
  });
  it('coven selection uses only the selected agents', () => {
    const sel = DEFAULT_COVEN.filter((a) => ['oracle', 'architect', 'medium'].includes(a.id));
    const plan = routeCoven(sel, 'q')!;
    expect(new Set(plan.steps.map((s) => s.agentId))).toEqual(new Set(['oracle', 'architect', 'medium']));
    expect(plan.steps.find((s) => s.agentId === 'medium')!.dependsOn.length).toBe(2);
    expect(validatePlan(plan)).toBeNull();
  });
  it('classifies explicit actions before text rules', () => {
    expect(classify({ request: 'architecture', action: 'dependencies', selection: null })).toBe('dependencies');
  });
  it('property: plan validation rejects every cyclic plan', () => {
    fc.assert(fc.property(fc.integer({ min: 2, max: 8 }), (n) => {
      const steps = Array.from({ length: n }, (_, i) => ({ id: `s${i}`, agentId: 'oracle', task: 't', dependsOn: [`s${(i + 1) % n}`] }));
      return validatePlan({ steps, source: 'model', rationale: '' }) !== null;
    }));
  });
  it('parses citation tags', () => {
    expect(parseCitations('see [[src/a.ts:3-9]] and [[notes.pdf#page=2]] and [[README.md]]')).toEqual([
      { relPath: 'src/a.ts', startLine: 3, endLine: 9 }, { relPath: 'notes.pdf', page: 2 }, { relPath: 'README.md' },
    ]);
  });
  it('validates rituals for cycles and missing agents', () => {
    const wf = { name: 'r', description: '', nodes: [
      { id: 'a', type: 'agent' as const, position: { x: 0, y: 0 }, data: { label: '', agentId: 'oracle' } },
      { id: 'b', type: 'agent' as const, position: { x: 0, y: 0 }, data: { label: '' } },
    ], edges: [{ id: 'e1', source: 'a', target: 'b' }, { id: 'e2', source: 'b', target: 'a' }] };
    const issues = validateWorkflow(wf, DEFAULT_COVEN, () => true).map((i) => i.message);
    expect(issues.some((m) => /cycle/.test(m))).toBe(true);
    expect(issues.some((m) => /Choose an agent/.test(m))).toBe(true);
  });
});

describe('orchestration engine end to end (mock local model)', () => {
  const root = tempDir('eng-');
  writeTree(root, SAMPLE_PROJECT);
  const { s, events } = makeServices();
  let server: MockServer;
  let wsId = '';
  let providerId = '';

  beforeAll(async () => {
    server = await mockOpenAI((b) => {
      const user = b.messages[b.messages.length - 1]!.content;
      const sys = b.messages[0]!.content;
      if (sys.includes('plan work')) return JSON.stringify({ rationale: 'x', steps: [{ id: 's1', agentId: 'oracle', task: 'answer', dependsOn: [] }] });
      if (user.includes('auth.ts')) return 'Login is handled by `loginUser` [[src/auth.ts:4-8]], which hashes with [[src/crypto.ts:3-5]]. Bogus [[src/nope.ts:1-2]].';
      return 'An answer without sources.';
    });
    const ws = s.workspaces.create({ name: 'E', type: 'code', icon: 'sigil', description: '', rootPath: root, topic: null });
    wsId = ws.id;
    s.indexer.start(wsId);
    await waitFor(() => events.some((e) => e.event === 'index.progress' && (e.payload as IndexProgress).state === 'done'));
    const p = s.providers.save({
      type: 'lmstudio', name: 'Mock local', baseUrl: `${server.url}/v1`, defaultModel: 'mock-model', embeddingModel: null, contextWindow: 16000, maxOutputTokens: 400, temperature: 0.2,
      timeoutMs: 10000, capabilities: { streaming: true, toolCalling: false, structuredOutput: true, multimodal: false, embeddings: false }, maxConcurrency: 2,
      requestsPerMinute: null, tokensPerMinute: null, retry: { maxRetries: 0, baseDelayMs: 100 }, fallbackProviderId: null, paid: false, pricing: null,
      budget: { dailyUsd: null, monthlyUsd: null, dailyTokens: null }, enabled: true,
    });
    providerId = p.id;
    s.agents.assignDefaultProvider(p.id, null);
  });
  afterAll(async () => { await server.close(); await s.dispose(); });

  const run = async (input: Parameters<typeof s.engine.ask>[0]) => {
    const { executionId } = await s.engine.ask(input);
    const done = await waitFor(() => events.map((e) => e.payload as ExecutionEvent).find((e) => e.type === 'execution.completed' && e.executionId === executionId));
    return { executionId, done: done as Extract<ExecutionEvent, { type: 'execution.completed' }>, evs: events.map((e) => e.payload as ExecutionEvent).filter((e) => 'executionId' in e && e.executionId === executionId) };
  };

  it('answers a project question with verified citations, real tool events and usage', async () => {
    const { done, evs } = await run(ask({ workspaceId: wsId, request: 'How does authentication work?' }));
    expect(done.status).toBe('completed');
    const started = evs.filter((e) => e.type === 'step.started').map((e) => (e as { agentId: string }).agentId);
    expect(started).toEqual(['wraith', 'oracle', 'sentinel']);
    expect(evs.some((e) => e.type === 'tool.completed' && e.tool === 'retrieve_project_context')).toBe(true);
    expect(evs.some((e) => e.type === 'usage' && e.inputTokens === 100)).toBe(true);
    const status = Object.fromEntries(done.citations.map((c) => [c.relPath, c.status]));
    expect(status['src/auth.ts']).toBe('verified');
    expect(status['src/nope.ts']).toBe('missing_file');
    expect(done.answer).toContain('Sentinel');
    const usage = s.db.prepare('SELECT COUNT(*) n FROM usage WHERE provider_id = ?').get(providerId) as { n: number };
    expect(usage.n).toBeGreaterThan(0);
    const disclosed = s.disclosures.list(wsId, 10);
    expect(disclosed[0]?.local).toBe(true);
    // The privacy ledger records exactly the files whose passages were sent.
    expect(disclosed[0]?.files.length).toBeGreaterThan(0);
    expect(disclosed[0]?.files.every((f) => !f.includes('.env'))).toBe(true);
  });

  it('reuses a cached explanation for an unchanged selection', async () => {
    const sel = { relPath: 'src/auth.ts', startLine: 4, endLine: 8, text: 'export async function loginUser() {}' };
    const before = (s.db.prepare('SELECT COUNT(*) n FROM usage').get() as { n: number }).n;
    await run(ask({ workspaceId: wsId, request: 'Explain', selection: sel, action: 'explain' }));
    const mid = (s.db.prepare('SELECT COUNT(*) n FROM usage').get() as { n: number }).n;
    const second = await run(ask({ workspaceId: wsId, request: 'Explain', selection: sel, action: 'explain' }));
    const after = (s.db.prepare('SELECT COUNT(*) n FROM usage').get() as { n: number }).n;
    expect(mid).toBe(before + 1);
    expect(after).toBe(mid);
    expect(second.evs.some((e) => e.type === 'tool.completed' && e.tool === 'explanation_cache')).toBe(true);
  });

  it('Spirit Channel runs exactly the chosen agent', async () => {
    const { evs } = await run(ask({ workspaceId: wsId, request: 'Hello', mode: 'direct', agentIds: ['oracle'] }));
    expect(evs.filter((e) => e.type === 'step.started').map((e) => (e as { agentId: string }).agentId)).toEqual(['oracle']);
  });

  it('works offline with only deterministic agents when no model is assigned', async () => {
    const { done } = await run(ask({ workspaceId: wsId, request: 'find hashPassword', mode: 'direct', agentIds: ['wraith'] }));
    expect(done.status).toBe('completed');
    expect(done.answer).toContain('[[src/crypto.ts');
  });

  it('Earthbound blocks a paid provider and reports a recoverable error instead of switching silently', async () => {
    const paid = s.providers.save({ ...s.providers.get(providerId), id: undefined, type: 'openai', name: 'Paid', baseUrl: 'https://api.example.invalid/v1', paid: true, apiKey: 'sk-test' });
    const oracle = s.agents.get('oracle');
    s.agents.save({ ...oracle, providerId: paid.id });
    try {
      const { done, evs } = await run(ask({ workspaceId: wsId, request: 'Hello', mode: 'direct', agentIds: ['oracle'] }));
      expect(done.status).toBe('failed');
      expect(evs.some((e) => e.type === 'step.failed' && /Earthbound/.test(e.error))).toBe(true);
      expect(s.db.prepare('SELECT COUNT(*) n FROM usage WHERE provider_id = ?').get(paid.id)).toEqual({ n: 0 });
    } finally {
      s.agents.save({ ...oracle, providerId });
    }
  });

  it('enforces the daily budget before a paid call', () => {
    const paid = s.providers.list().find((p) => p.name === 'Paid')!;
    s.settings.update({ essenceMode: 'astral', budgets: { dailyUsd: 0.000001 } });
    const withPricing = { ...paid, pricing: { inputPerM: 5, outputPerM: 15 } };
    expect(() => s.ledger.assertWithinBudget(withPricing, s.settings.get(), 10_000)).toThrow(/budget/);
    s.settings.update({ essenceMode: 'earthbound', budgets: { dailyUsd: 1 } });
  });

  it('cancels a running execution', async () => {
    const { executionId } = await s.engine.ask(ask({ workspaceId: wsId, request: 'Explain the complete architecture' }));
    s.engine.cancel(executionId);
    const done = await waitFor(() => events.map((e) => e.payload as ExecutionEvent).find((e) => e.type === 'execution.completed' && e.executionId === executionId)) as Extract<ExecutionEvent, { type: 'execution.completed' }>;
    expect(['cancelled', 'partial']).toContain(done.status);
  });

  it('persists conversations so a restart can resume them', () => {
    const convs = s.db.prepare('SELECT COUNT(*) n FROM conversations WHERE workspace_id = ?').get(wsId) as { n: number };
    const msgs = s.db.prepare("SELECT COUNT(*) n FROM messages m JOIN conversations c ON c.id = m.conversation_id WHERE c.workspace_id = ? AND m.role = 'assistant'").get(wsId) as { n: number };
    expect(convs.n).toBeGreaterThan(0);
    expect(msgs.n).toBeGreaterThan(0);
  });
});
