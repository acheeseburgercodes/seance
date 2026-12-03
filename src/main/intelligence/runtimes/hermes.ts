import { randomUUID } from 'node:crypto';
import type { RuntimeConfig, RuntimeHealth } from '@shared/types';
import { isLocalUrl } from '../providers/catalog';
import { ensureOk, joinUrl, ProviderHttpError, sseData } from '../providers/types';
import type { DisclosureLog } from '../../security/disclosure';
import { redactSecrets } from '../../security/sensitive';
import { SeanceError, truncate } from '../../util';
import { SAFETY_PREAMBLE } from './native';
import { LEVEL_GUIDE, type AgentRuntime, type RuntimeEvent, type RuntimeResult, type RuntimeTask } from './types';

/**
 * Adapter for the Hermes Agent API server (Nous Research), enabled with API_SERVER_ENABLED=true and started by
 * `hermes gateway`. Uses only documented endpoints:
 *   GET  /health, GET /v1/capabilities, GET /v1/models
 *   POST /v1/runs, GET /v1/runs/{id}/events (SSE), POST /v1/runs/{id}/stop
 *   GET  /api/sessions/{id}
 * Contract documented at https://hermes-agent.nousresearch.com/docs/user-guide/features/api-server
 */
export const HERMES_REQUIRED_FEATURES = ['run_submission', 'run_events_sse', 'run_stop'] as const;
export const HERMES_API_CONTRACT = 'hermes.api_server.capabilities';

export class HermesRuntime implements AgentRuntime {
  readonly type = 'hermes' as const;
  private active = new Map<string, string>(); // executionId:stepId -> run_id
  private caps: Record<string, boolean> | null = null;

  constructor(private readonly cfg: RuntimeConfig, private readonly apiKey: () => string | null, private readonly disclosures: DisclosureLog) {}

  get id(): string { return this.cfg.id; }

  private headers(extra: Record<string, string> = {}): Record<string, string> {
    const key = this.apiKey();
    return { 'Content-Type': 'application/json', ...(key ? { Authorization: `Bearer ${key}` } : {}), ...extra };
  }

  async connect(): Promise<void> { await this.capabilities(); }
  async disconnect(): Promise<void> { this.caps = null; }
  async dispose(): Promise<void> { this.active.clear(); }

  async capabilities(): Promise<Record<string, boolean>> {
    const res = await ensureOk(await fetch(joinUrl(this.cfg.baseUrl, 'v1/capabilities'), { headers: this.headers(), signal: AbortSignal.timeout(8000) }));
    const body = (await res.json()) as { object?: string; features?: Record<string, boolean> };
    if (body.object !== HERMES_API_CONTRACT) throw new SeanceError('incompatible', `Endpoint did not identify as a Hermes API server (object=${body.object ?? 'missing'}).`);
    this.caps = body.features ?? {};
    return this.caps;
  }

  async health(): Promise<RuntimeHealth> {
    const base: RuntimeHealth = { runtimeId: this.cfg.id, ok: false, status: 'unreachable', version: null, latencyMs: null, capabilities: {}, profiles: [], message: '', checkedAt: Date.now() };
    const t0 = Date.now();
    try {
      const h = await fetch(joinUrl(this.cfg.baseUrl, 'health'), { signal: AbortSignal.timeout(5000) });
      base.latencyMs = Date.now() - t0;
      if (!h.ok) return { ...base, message: `Health check returned HTTP ${h.status}.` };
      base.version = h.headers.get('x-hermes-version') ?? h.headers.get('server');
    } catch (e) {
      return { ...base, message: `Hermes API server is not reachable at ${this.cfg.baseUrl}. Enable it with API_SERVER_ENABLED=true in ~/.hermes/.env and run "hermes gateway". (${(e as Error).message})` };
    }
    try {
      const caps = await this.capabilities();
      const missing = HERMES_REQUIRED_FEATURES.filter((f) => !caps[f]);
      let profiles: string[] = [];
      try {
        const m = (await (await ensureOk(await fetch(joinUrl(this.cfg.baseUrl, 'v1/models'), { headers: this.headers(), signal: AbortSignal.timeout(5000) }))).json()) as { data?: Array<{ id: string }> };
        profiles = (m.data ?? []).map((x) => x.id);
      } catch { /* optional */ }
      if (missing.length) {
        return { ...base, status: 'incompatible', capabilities: caps, profiles, message: `This Hermes version lacks required API features: ${missing.join(', ')}. Update Hermes Agent.` };
      }
      const delegation = caps.run_events_sse ? 'subagent lifecycle events are streamed on /v1/runs/{id}/events' : 'no delegation events';
      return { ...base, ok: true, status: 'healthy', capabilities: caps, profiles, message: `Connected · ${profiles.length ? `profile(s): ${profiles.join(', ')}` : 'default profile'} · ${delegation}` };
    } catch (e) {
      if (e instanceof ProviderHttpError && (e.status === 401 || e.status === 403)) return { ...base, status: 'auth_failed', message: 'Hermes rejected the API key (API_SERVER_KEY).' };
      if (e instanceof SeanceError) return { ...base, status: 'incompatible', message: e.message };
      return { ...base, status: 'error', message: (e as Error).message };
    }
  }

  async createSession(workspaceId: string, conversationId: string): Promise<string> {
    // Session isolation: one Hermes transcript per SÉANCE conversation, namespaced by workspace.
    return `seance-${workspaceId}-${conversationId}`.replace(/[^A-Za-z0-9_-]/g, '-').slice(0, 120);
  }

  async getSession(sessionId: string): Promise<{ id: string; messages: number } | null> {
    try {
      const res = await ensureOk(await fetch(joinUrl(this.cfg.baseUrl, `api/sessions/${encodeURIComponent(sessionId)}`), { headers: this.headers(), signal: AbortSignal.timeout(5000) }));
      const j = (await res.json()) as { id?: string; message_count?: number };
      return { id: j.id ?? sessionId, messages: j.message_count ?? 0 };
    } catch {
      return null;
    }
  }

  async cancel(executionId: string): Promise<void> {
    for (const [key, runId] of this.active) {
      if (key.startsWith(`${executionId}:`)) {
        await fetch(joinUrl(this.cfg.baseUrl, `v1/runs/${encodeURIComponent(runId)}/stop`), { method: 'POST', headers: this.headers(), body: '{}', signal: AbortSignal.timeout(5000) }).catch(() => undefined);
      }
    }
  }

  async execute(t: RuntimeTask, emit: (e: RuntimeEvent) => void, signal: AbortSignal): Promise<RuntimeResult> {
    if (!this.caps) await this.capabilities();
    const sessionId = await this.createSession(t.workspaceId, t.conversationId ?? t.executionId);
    const instructions = [
      SAFETY_PREAMBLE,
      t.agent.instructions,
      `Explanation level: ${LEVEL_GUIDE[t.level]}`,
      'Use the SÉANCE MCP tools (search_project, read_file_range, find_symbol, ...) to inspect the user\'s workspace. They are read-only and scoped to this workspace.',
      `SÉANCE workspace id: ${t.workspaceId}. Pass it as "workspace_id" to SÉANCE tools.`,
    ].join('\n\n');
    const input = redactSecrets([
      t.context ? `Evidence already retrieved by SÉANCE:\n${t.context}` : '',
      ...t.upstream.map((u) => `Findings from ${u.agentName}:\n${truncate(u.output, 6000)}`),
      `Request: ${t.request}`,
      t.task !== t.request ? `Task: ${t.task}` : '',
    ].filter(Boolean).join('\n\n')).text;

    this.disclosures.record({
      workspaceId: t.workspaceId, recipientType: 'runtime', recipientId: this.cfg.id, recipientName: `Hermes · ${this.cfg.name}`, local: isLocalUrl(this.cfg.baseUrl),
      summary: `${t.agent.name}: ${truncate(t.task, 120)}`, files: t.contextFiles, bytes: Buffer.byteLength(input + instructions),
    });

    const body: Record<string, unknown> = { input, instructions, session_id: sessionId };
    if (this.cfg.profile) body.model = this.cfg.profile;
    const res = await ensureOk(await fetch(joinUrl(this.cfg.baseUrl, 'v1/runs'), {
      method: 'POST', signal,
      headers: this.headers({ 'Idempotency-Key': `seance-${t.executionId}-${t.stepId}-${randomUUID().slice(0, 8)}`, 'X-Hermes-Session-Key': `seance:workspace:${t.workspaceId}` }),
      body: JSON.stringify(body),
    }));
    const created = (await res.json()) as { run_id?: string; id?: string };
    const runId = created.run_id ?? created.id;
    if (!runId) throw new SeanceError('hermes_protocol', 'Hermes did not return a run_id.');
    const key = `${t.executionId}:${t.stepId}`;
    this.active.set(key, runId);
    const onAbort = () => { void this.cancel(t.executionId); };
    signal.addEventListener('abort', onAbort, { once: true });

    let output = '';
    try {
      const events = await ensureOk(await fetch(joinUrl(this.cfg.baseUrl, `v1/runs/${encodeURIComponent(runId)}/events`), {
        headers: { ...this.headers(), Accept: 'text/event-stream' }, signal: AbortSignal.any([signal, AbortSignal.timeout(this.cfg.timeoutMs)]),
      }));
      for await (const { event, data } of sseData(events, signal)) {
        let p: Record<string, unknown>;
        try { p = JSON.parse(data) as Record<string, unknown>; } catch { continue; }
        const type = event ?? (p.event as string | undefined) ?? (p.type as string | undefined) ?? '';
        const payload = (p.data && typeof p.data === 'object' ? p.data : p) as Record<string, unknown>;
        switch (type) {
          case 'message.delta': {
            const text = String(payload.delta ?? payload.text ?? payload.content ?? '');
            if (text) { output += text; emit({ type: 'delta', text }); }
            break;
          }
          case 'message.interim':
            if (!payload.already_streamed && payload.text) emit({ type: 'notice', message: truncate(String(payload.text), 300) });
            break;
          case 'tool.started':
            emit({ type: 'tool.started', tool: String(payload.tool ?? 'tool'), args: truncate(String(payload.preview ?? ''), 300) });
            break;
          case 'tool.completed':
            emit({ type: 'tool.completed', tool: String(payload.tool ?? 'tool'), ok: !payload.error, preview: truncate(String(payload.preview ?? ''), 240), durationMs: Math.round(Number(payload.duration ?? 0) * 1000) });
            break;
          case 'subagent.start':
          case 'subagent.started':
            emit({ type: 'subagent.started', childId: String(payload.child_session_id ?? payload.delegation_id ?? randomUUID().slice(0, 8)), task: truncate(String(payload.goal ?? payload.task ?? payload.summary ?? 'delegated task'), 200) });
            break;
          case 'subagent.complete':
          case 'subagent.completed':
            emit({ type: 'subagent.completed', childId: String(payload.child_session_id ?? payload.delegation_id ?? ''), status: String(payload.status ?? 'completed'), summary: truncate(String(payload.summary ?? ''), 400) });
            break;
          case 'run.completed': {
            const final = typeof payload.output === 'string' ? payload.output : output;
            const usage = payload.usage as { input_tokens?: number; output_tokens?: number } | undefined;
            const runtime = payload.runtime as { provider?: string; model?: string } | undefined;
            if (usage) emit({ type: 'usage', providerId: `hermes:${runtime?.provider ?? this.cfg.id}`, model: runtime?.model ?? 'hermes-agent', inputTokens: usage.input_tokens ?? 0, outputTokens: usage.output_tokens ?? 0, costUsd: null, estimated: false });
            if (final && final !== output) { emit({ type: 'delta', text: final.startsWith(output) ? final.slice(output.length) : `\n\n${final}` }); }
            const incomplete = payload.error_code === 'iteration_budget_exhausted' || payload.status === 'incomplete';
            return { output: final || output, refs: [], status: incomplete ? 'incomplete' : 'completed' };
          }
          case 'run.failed':
          case 'run.interrupted':
            return { output, refs: [], status: 'failed', error: String(payload.error ?? `Hermes run ${type.split('.')[1]}`) };
          case 'run.cancelled':
            return { output, refs: [], status: 'cancelled' };
          default:
            break;
        }
      }
      // Stream ended without a terminal event: poll the run once for its status rather than assuming success.
      const poll = (await (await ensureOk(await fetch(joinUrl(this.cfg.baseUrl, `v1/runs/${encodeURIComponent(runId)}`), { headers: this.headers(), signal: AbortSignal.timeout(8000) }))).json()) as { status?: string; output?: string; error?: string };
      if (poll.status === 'completed') return { output: poll.output ?? output, refs: [], status: 'completed' };
      return { output, refs: [], status: poll.status === 'cancelled' ? 'cancelled' : 'failed', error: poll.error ?? `Hermes run ended with status "${poll.status ?? 'unknown'}"` };
    } finally {
      signal.removeEventListener('abort', onAbort);
      this.active.delete(key);
    }
  }
}
