import { z } from 'zod';
import type { RuntimeConfig, RuntimeHealth } from '@shared/types';
import { isLocalUrl } from '../providers/catalog';
import { ensureOk, joinUrl, sseData } from '../providers/types';
import type { DisclosureLog } from '../../security/disclosure';
import { redactSecrets } from '../../security/sensitive';
import { SeanceError, truncate } from '../../util';
import type { AgentRuntime, RuntimeEvent, RuntimeResult, RuntimeTask } from './types';

/**
 * Explicit protocol adapter for user-registered agents: "seance-agent/1" (see docs/external-agent-protocol.md).
 * An OpenAI-compatible model server is NOT an agent runtime and must be registered as a model provider instead.
 */
const healthSchema = z.object({ protocol: z.literal('seance-agent/1'), name: z.string().max(120), version: z.string().max(60).optional(), capabilities: z.record(z.boolean()).default({}) });
const eventSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('delta'), text: z.string().max(100_000) }),
  z.object({ type: z.literal('tool'), name: z.string().max(120), status: z.enum(['started', 'completed', 'failed']), preview: z.string().max(2000).default('') }),
  z.object({ type: z.literal('done'), output: z.string().max(500_000) }),
  z.object({ type: z.literal('error'), message: z.string().max(2000) }),
]);

export class ExternalRuntime implements AgentRuntime {
  readonly type = 'external' as const;
  constructor(private readonly cfg: RuntimeConfig, private readonly apiKey: () => string | null, private readonly disclosures: DisclosureLog) {}
  get id(): string { return this.cfg.id; }

  private headers(): Record<string, string> {
    const k = this.apiKey();
    return { 'Content-Type': 'application/json', ...(k ? { Authorization: `Bearer ${k}` } : {}) };
  }

  async connect(): Promise<void> { await this.capabilities(); }
  async disconnect(): Promise<void> {}
  async dispose(): Promise<void> {}
  async createSession(workspaceId: string, conversationId: string): Promise<string> { return `${workspaceId}:${conversationId}`; }
  async getSession(): Promise<null> { return null; }

  async capabilities(): Promise<Record<string, boolean>> {
    const res = await ensureOk(await fetch(joinUrl(this.cfg.baseUrl, 'health'), { headers: this.headers(), signal: AbortSignal.timeout(6000) }));
    const parsed = healthSchema.safeParse(await res.json());
    if (!parsed.success) throw new SeanceError('incompatible', 'Endpoint does not implement the seance-agent/1 protocol.');
    return parsed.data.capabilities;
  }

  async health(): Promise<RuntimeHealth> {
    const t0 = Date.now();
    try {
      const res = await ensureOk(await fetch(joinUrl(this.cfg.baseUrl, 'health'), { headers: this.headers(), signal: AbortSignal.timeout(6000) }));
      const parsed = healthSchema.safeParse(await res.json());
      if (!parsed.success) return { runtimeId: this.cfg.id, ok: false, status: 'incompatible', version: null, latencyMs: Date.now() - t0, capabilities: {}, profiles: [], message: 'Endpoint does not implement the seance-agent/1 protocol.', checkedAt: Date.now() };
      return { runtimeId: this.cfg.id, ok: true, status: 'healthy', version: parsed.data.version ?? null, latencyMs: Date.now() - t0, capabilities: parsed.data.capabilities, profiles: [], message: `Connected to ${parsed.data.name}`, checkedAt: Date.now() };
    } catch (e) {
      return { runtimeId: this.cfg.id, ok: false, status: 'unreachable', version: null, latencyMs: null, capabilities: {}, profiles: [], message: (e as Error).message, checkedAt: Date.now() };
    }
  }

  async cancel(executionId: string): Promise<void> {
    await fetch(joinUrl(this.cfg.baseUrl, 'cancel'), { method: 'POST', headers: this.headers(), body: JSON.stringify({ executionId }), signal: AbortSignal.timeout(5000) }).catch(() => undefined);
  }

  async execute(t: RuntimeTask, emit: (e: RuntimeEvent) => void, signal: AbortSignal): Promise<RuntimeResult> {
    const payload = {
      executionId: t.executionId, sessionId: await this.createSession(t.workspaceId, t.conversationId ?? t.executionId),
      instructions: t.agent.instructions, task: t.task, request: t.request, level: t.level,
      context: redactSecrets(t.context).text, upstream: t.upstream.map((u) => ({ agent: u.agentName, output: truncate(u.output, 6000) })),
    };
    const body = JSON.stringify(payload);
    this.disclosures.record({ workspaceId: t.workspaceId, recipientType: 'runtime', recipientId: this.cfg.id, recipientName: `External · ${this.cfg.name}`, local: isLocalUrl(this.cfg.baseUrl), summary: `${t.agent.name}: ${truncate(t.task, 120)}`, files: t.contextFiles, bytes: body.length });
    const res = await ensureOk(await fetch(joinUrl(this.cfg.baseUrl, 'execute'), { method: 'POST', headers: { ...this.headers(), Accept: 'text/event-stream' }, body, signal: AbortSignal.any([signal, AbortSignal.timeout(this.cfg.timeoutMs)]) }));
    let output = '';
    for await (const { data } of sseData(res, signal)) {
      let raw: unknown;
      try { raw = JSON.parse(data); } catch { continue; }
      const ev = eventSchema.safeParse(raw);
      if (!ev.success) continue; // untrusted: ignore malformed events
      const e = ev.data;
      if (e.type === 'delta') { output += e.text; emit({ type: 'delta', text: e.text }); }
      else if (e.type === 'tool') {
        if (e.status === 'started') emit({ type: 'tool.started', tool: e.name, args: truncate(e.preview, 300) });
        else emit({ type: 'tool.completed', tool: e.name, ok: e.status === 'completed', preview: truncate(e.preview, 240), durationMs: 0 });
      } else if (e.type === 'done') return { output: e.output || output, refs: [], status: 'completed' };
      else return { output, refs: [], status: 'failed', error: e.message };
    }
    return { output, refs: [], status: output ? 'incomplete' : 'failed', error: output ? undefined : 'Stream ended without a done event' };
  }
}
