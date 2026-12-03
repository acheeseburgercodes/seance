import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { ExecutionEvent, IndexProgress } from '../../src/shared/types';
import { askInputSchema } from '../../src/shared/schemas';
import { HERMES_AGENT } from '../../src/main/intelligence/agents/coven';
import { SAMPLE_PROJECT, makeServices, mockServer, tempDir, waitFor, writeTree, type MockServer } from './helpers';

/**
 * Contract test for the Hermes adapter against a mock that implements the documented Hermes API server
 * surface (capabilities, runs, run events SSE, stop). It verifies SÉANCE's side of the protocol; a live
 * Hermes installation is exercised by the manual test in docs/hermes.md.
 */
describe('Hermes runtime adapter', () => {
  const KEY = 'test-hermes-key';
  let hermes: MockServer;
  let stopCalled = false;
  const { s, events } = makeServices();
  let wsId = '';
  let runtimeId = '';

  beforeAll(async () => {
    hermes = await mockServer(async (req, body, res) => {
      const authed = req.headers.authorization === `Bearer ${KEY}`;
      if (req.url === '/health') { res.writeHead(200, { 'content-type': 'application/json' }).end('{"status":"ok"}'); return; }
      if (!authed) { res.writeHead(401).end('{"error":"unauthorized"}'); return; }
      if (req.url === '/v1/capabilities') {
        res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ object: 'hermes.api_server.capabilities', platform: 'hermes-agent', model: 'hermes-agent', features: { chat_completions: true, responses_api: true, run_submission: true, run_status: true, run_events_sse: true, run_stop: true } }));
        return;
      }
      if (req.url === '/v1/models') { res.writeHead(200, { 'content-type': 'application/json' }).end('{"data":[{"id":"hermes-agent"}]}'); return; }
      if (req.url === '/v1/runs' && req.method === 'POST') {
        const b = body as { input: string; session_id: string };
        const id = b.input.includes('SLOW') ? 'run_slow' : 'run_1';
        res.writeHead(202, { 'content-type': 'application/json' }).end(JSON.stringify({ run_id: id, status: 'started' }));
        return;
      }
      if (req.url === '/v1/runs/run_1/events') {
        res.writeHead(200, { 'content-type': 'text/event-stream' });
        const send = (event: string, data: unknown) => res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
        res.write(': keepalive\n\n');
        send('tool.started', { tool: 'mcp_seance_search_project', preview: '{"query":"login"}' });
        send('tool.completed', { tool: 'mcp_seance_search_project', duration: 0.12, error: false, preview: '3 hits' });
        send('subagent.start', { child_session_id: 'child_a', delegation_id: 'd1', goal: 'Inspect crypto module' });
        send('subagent.complete', { child_session_id: 'child_a', delegation_id: 'd1', status: 'completed', summary: 'Uses sha256' });
        send('message.delta', { delta: 'Hermes says: login uses ' });
        send('message.delta', { delta: 'sha256 [[src/crypto.ts:3-5]].' });
        send('run.completed', { output: 'Hermes says: login uses sha256 [[src/crypto.ts:3-5]].', usage: { input_tokens: 900, output_tokens: 80 }, runtime: { provider: 'openrouter', model: 'some/model' } });
        res.end();
        return;
      }
      if (req.url === '/v1/runs/run_slow/events') {
        res.writeHead(200, { 'content-type': 'text/event-stream' });
        res.write(`event: message.delta\ndata: ${JSON.stringify({ delta: 'thinking...' })}\n\n`);
        const t = setInterval(() => { if (stopCalled) { res.write(`event: run.cancelled\ndata: {}\n\n`); res.end(); clearInterval(t); } }, 20);
        return;
      }
      if (req.url?.endsWith('/stop')) { stopCalled = true; res.writeHead(200).end('{}'); return; }
      res.writeHead(404).end();
    });
    const root = tempDir('herm-');
    writeTree(root, SAMPLE_PROJECT);
    const ws = s.workspaces.create({ name: 'H', type: 'code', icon: 'sigil', description: '', rootPath: root, topic: null });
    wsId = ws.id;
    s.indexer.start(wsId);
    await waitFor(() => events.some((e) => e.event === 'index.progress' && (e.payload as IndexProgress).state === 'done'));
    const rt = s.runtimes.save({ type: 'hermes', name: 'Local Hermes', baseUrl: hermes.url, profile: null, enabled: true, timeoutMs: 20000, apiKey: KEY });
    runtimeId = rt.id;
    s.agents.save(HERMES_AGENT(rt.id));
  });
  afterAll(async () => { await hermes.close(); await s.dispose(); });

  it('reports health, compatibility and profiles', async () => {
    const h = await s.runtimes.test(runtimeId);
    expect(h).toMatchObject({ ok: true, status: 'healthy', profiles: ['hermes-agent'] });
  });

  it('reports authentication failures clearly', async () => {
    const bad = s.runtimes.save({ type: 'hermes', name: 'Bad key', baseUrl: hermes.url, profile: null, enabled: true, timeoutMs: 5000, apiKey: 'wrong' });
    const h = await s.runtimes.test(bad.id);
    expect(h.status).toBe('auth_failed');
  });

  it('executes a real run and streams tool and delegation events into the timeline', async () => {
    const { executionId } = await s.engine.ask(askInputSchema.parse({ workspaceId: wsId, conversationId: null, request: 'How is login hashed?', mode: 'direct', agentIds: ['hermes'] }));
    const done = await waitFor(() => events.map((e) => e.payload as ExecutionEvent).find((e) => e.type === 'execution.completed' && e.executionId === executionId)) as Extract<ExecutionEvent, { type: 'execution.completed' }>;
    const evs = events.map((e) => e.payload as ExecutionEvent).filter((e) => 'executionId' in e && e.executionId === executionId);
    expect(done.status).toBe('completed');
    expect(done.answer).toContain('sha256');
    expect(done.citations[0]).toMatchObject({ relPath: 'src/crypto.ts', status: 'verified' });
    expect(evs.some((e) => e.type === 'subagent.started' && e.childId === 'child_a')).toBe(true);
    expect(evs.some((e) => e.type === 'subagent.completed' && e.summary === 'Uses sha256')).toBe(true);
    expect(evs.some((e) => e.type === 'tool.completed' && e.tool === 'mcp_seance_search_project')).toBe(true);
    expect(evs.some((e) => e.type === 'usage' && e.inputTokens === 900 && e.model === 'some/model')).toBe(true);
    const runReq = hermes.requests.find((r) => r.url === '/v1/runs')!;
    expect((runReq.body as { session_id: string }).session_id).toContain(wsId);
    expect(runReq.headers['x-hermes-session-key']).toBe(`seance:workspace:${wsId}`);
  });

  it('cancels through POST /v1/runs/{id}/stop', async () => {
    const { executionId } = await s.engine.ask(askInputSchema.parse({ workspaceId: wsId, conversationId: null, request: 'SLOW task', mode: 'direct', agentIds: ['hermes'] }));
    await waitFor(() => events.some((e) => (e.payload as ExecutionEvent).type === 'step.delta' && (e.payload as { executionId: string }).executionId === executionId));
    s.engine.cancel(executionId);
    const done = await waitFor(() => events.map((e) => e.payload as ExecutionEvent).find((e) => e.type === 'execution.completed' && e.executionId === executionId)) as Extract<ExecutionEvent, { type: 'execution.completed' }>;
    expect(stopCalled).toBe(true);
    expect(['cancelled', 'partial']).toContain(done.status);
  });

  it('fails honestly when Hermes is disconnected', async () => {
    s.runtimes.save({ id: runtimeId, type: 'hermes', name: 'Local Hermes', baseUrl: 'http://127.0.0.1:9', profile: null, enabled: true, timeoutMs: 3000 });
    const { executionId } = await s.engine.ask(askInputSchema.parse({ workspaceId: wsId, conversationId: null, request: 'x', mode: 'direct', agentIds: ['hermes'] }));
    const done = await waitFor(() => events.map((e) => e.payload as ExecutionEvent).find((e) => e.type === 'execution.completed' && e.executionId === executionId)) as Extract<ExecutionEvent, { type: 'execution.completed' }>;
    expect(done.status).toBe('failed');
    expect(done.answer).toMatch(/unavailable|not reachable/i);
  });
});

describe('SÉANCE MCP tool server for Hermes', () => {
  const { s, events } = makeServices();
  let url = '';
  let token = '';
  let wsId = '';
  const call = (body: unknown, auth = `Bearer ${token}`) => fetch(url, { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', authorization: auth }, body: JSON.stringify(body) });

  beforeAll(async () => {
    const root = tempDir('mcp-');
    writeTree(root, SAMPLE_PROJECT);
    wsId = s.workspaces.create({ name: 'M', type: 'code', icon: 'sigil', description: '', rootPath: root, topic: null }).id;
    s.indexer.start(wsId);
    await waitFor(() => events.some((e) => e.event === 'index.progress' && (e.payload as IndexProgress).state === 'done'));
    const rt = s.runtimes.save({ type: 'hermes', name: 'H', baseUrl: 'http://127.0.0.1:9', profile: null, enabled: true, timeoutMs: 5000 });
    s.agents.save(HERMES_AGENT(rt.id));
    await s.toolServer.start(0 + 47390);
    const info = s.toolServer.info();
    url = info.url!;
    token = /Bearer (\S+)"/.exec(info.hermesConfigSnippet!)![1]!;
  });
  afterAll(async () => { await s.dispose(); });

  it('rejects unauthenticated requests', async () => {
    const r = await call({ jsonrpc: '2.0', id: 1, method: 'tools/list' }, 'Bearer nope');
    expect(r.status).toBe(401);
  });

  it('lists only the Hermes agent\'s allowed tools', async () => {
    const r = await call({ jsonrpc: '2.0', id: 1, method: 'tools/list', params: {} });
    const j = (await r.json()) as { result: { tools: Array<{ name: string }> } };
    const names = j.result.tools.map((t) => t.name);
    expect(names).toContain('search_project');
    expect(names).not.toContain('save_learning_note');
  });

  it('refuses workspaces that were not granted, then serves a granted one', async () => {
    const args = { name: 'find_symbol', arguments: { workspace_id: wsId, name: 'loginUser' } };
    const denied = (await (await call({ jsonrpc: '2.0', id: 2, method: 'tools/call', params: args })).json()) as { result: { isError: boolean } };
    expect(denied.result.isError).toBe(true);
    s.toolServer.grant(wsId);
    const ok = (await (await call({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: args })).json()) as { result: { content: Array<{ text: string }> } };
    expect(ok.result.content[0]!.text).toContain('src/auth.ts');
  });

  it('cannot read files outside the workspace', async () => {
    s.toolServer.grant(wsId);
    const r = (await (await call({ jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name: 'read_file_range', arguments: { workspace_id: wsId, path: '../../../Windows/win.ini' } } })).json()) as { result: { isError: boolean } };
    expect(r.result.isError).toBe(true);
    const env = (await (await call({ jsonrpc: '2.0', id: 5, method: 'tools/call', params: { name: 'read_file_range', arguments: { workspace_id: wsId, path: '.env' } } })).json()) as { result: { isError: boolean } };
    expect(env.result.isError).toBe(true);
  });
});
