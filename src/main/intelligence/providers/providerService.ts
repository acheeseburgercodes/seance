import type { z } from 'zod';
import type { providerInputSchema } from '@shared/schemas';
import type { AppSettings, ModelInfo, ProviderConfig, ProviderHealth, ProviderType } from '@shared/types';
import type { DB } from '../../database/db';
import { json } from '../../database/db';
import type { DisclosureLog } from '../../security/disclosure';
import { redactSecrets } from '../../security/sensitive';
import type { Vault } from '../../security/vault';
import { SeanceError, estimateTokens, newId, now, sleep } from '../../util';
import type { UsageLedger } from '../budgets/ledger';
import { anthropicAdapter } from './anthropic';
import { PROVIDER_PRESETS, isLocalUrl } from './catalog';
import { geminiAdapter } from './gemini';
import { ollamaAdapter } from './ollama';
import { openAICompatibleAdapter } from './openaiCompatible';
import { ProviderHttpError, type ChatEvent, type ChatMessage, type ProviderAdapter, type ToolSpec } from './types';

const ADAPTERS: Record<ProviderType, ProviderAdapter> = {
  openai: openAICompatibleAdapter, groq: openAICompatibleAdapter, openrouter: openAICompatibleAdapter, deepseek: openAICompatibleAdapter,
  mistral: openAICompatibleAdapter, 'openai-compatible': openAICompatibleAdapter, lmstudio: openAICompatibleAdapter, llamacpp: openAICompatibleAdapter,
  localai: openAICompatibleAdapter, vllm: openAICompatibleAdapter, anthropic: anthropicAdapter, gemini: geminiAdapter, ollama: ollamaAdapter,
};

class Semaphore {
  private active = 0;
  private queue: Array<() => void> = [];
  constructor(public max: number) {}
  async acquire(signal: AbortSignal): Promise<() => void> {
    if (this.active >= this.max) {
      await new Promise<void>((resolve, reject) => {
        const go = () => { signal.removeEventListener('abort', onAbort); resolve(); };
        const onAbort = () => { this.queue = this.queue.filter((q) => q !== go); reject(new SeanceError('cancelled', 'Cancelled while queued')); };
        this.queue.push(go);
        signal.addEventListener('abort', onAbort, { once: true });
      });
    }
    this.active++;
    let released = false;
    return () => {
      if (released) return;
      released = true;
      this.active--;
      this.queue.shift()?.();
    };
  }
}

export interface CallMeta {
  agentId: string | null;
  workspaceId: string | null;
  executionId: string | null;
  /** Workspace files whose content is included, for the privacy ledger. */
  files: string[];
  purpose: string;
  /** True when the user explicitly chose this provider for this agent/task (required for cloud calls in Astral mode). */
  explicit: boolean;
}

export interface CallOptions {
  model?: string | null;
  messages: ChatMessage[];
  temperature?: number | null;
  maxTokens?: number | null;
  tools?: ToolSpec[];
  jsonMode?: boolean;
  signal: AbortSignal;
}

export interface CallResult { text: string; usage: { input: number; output: number; estimated: boolean }; providerId: string; model: string; costUsd: number | null; latencyMs: number }

export class ProviderService {
  private semaphores = new Map<string, Semaphore>();
  private minuteWindow = new Map<string, number[]>();

  constructor(
    private readonly db: DB,
    private readonly vault: Vault,
    private readonly ledger: UsageLedger,
    private readonly disclosures: DisclosureLog,
    private readonly settings: () => AppSettings,
  ) {}

  // ----------------------------------------------------------------- CRUD

  list(): ProviderConfig[] {
    return (this.db.prepare('SELECT id, config FROM providers ORDER BY created_at').all() as Array<{ id: string; config: string }>).map((r) => ({
      ...json<ProviderConfig>(r.config, {} as ProviderConfig), id: r.id, hasCredential: this.vault.has(`provider:${r.id}`),
    }));
  }

  get(id: string): ProviderConfig {
    const p = this.list().find((x) => x.id === id);
    if (!p) throw new SeanceError('provider_missing', `Provider ${id} is not configured`);
    return p;
  }

  save(input: z.infer<typeof providerInputSchema>): ProviderConfig {
    const id = input.id ?? newId('prov');
    const existing = input.id ? this.list().find((p) => p.id === id) : undefined;
    const { apiKey, ...rest } = input;
    const cfg: ProviderConfig = { ...rest, id, hasCredential: false, createdAt: existing?.createdAt ?? now() };
    if (cfg.fallbackProviderId === id) cfg.fallbackProviderId = null;
    this.db.prepare('INSERT INTO providers (id, config, created_at) VALUES (?,?,?) ON CONFLICT(id) DO UPDATE SET config = excluded.config').run(id, JSON.stringify(cfg), cfg.createdAt);
    if (apiKey !== undefined) this.vault.set(`provider:${id}`, apiKey.trim());
    this.semaphores.delete(id);
    return this.get(id);
  }

  delete(id: string): void {
    this.db.prepare('DELETE FROM providers WHERE id = ?').run(id);
    this.vault.delete(`provider:${id}`);
  }

  isLocal(p: ProviderConfig): boolean {
    return !p.paid && isLocalUrl(p.baseUrl);
  }

  // ----------------------------------------------------------------- health

  async test(id: string): Promise<ProviderHealth> {
    const p = this.get(id);
    const preset = PROVIDER_PRESETS[p.type];
    const key = this.vault.get(`provider:${id}`);
    const base: Omit<ProviderHealth, 'ok' | 'status' | 'message'> = { providerId: id, latencyMs: null, models: [], checkedAt: now() };
    if (preset.needsKey && !key) return { ...base, ok: false, status: 'misconfigured', message: 'An API key is required for this provider. Note: consumer chat subscriptions do not include API access.' };
    const t0 = Date.now();
    try {
      const models = await ADAPTERS[p.type].listModels(p, key, AbortSignal.timeout(Math.min(p.timeoutMs, 15000)));
      const latencyMs = Date.now() - t0;
      if (p.defaultModel && models.length && !models.some((m) => m.id === p.defaultModel || m.id === `${p.defaultModel}:latest`)) {
        return { ...base, latencyMs, models, ok: false, status: 'model_missing', message: `Connected, but model "${p.defaultModel}" is not available. ${models.length} other model(s) found.` };
      }
      return { ...base, latencyMs, models, ok: true, status: 'healthy', message: `Connected in ${latencyMs} ms · ${models.length} model(s)` };
    } catch (e) {
      const latencyMs = Date.now() - t0;
      if (e instanceof ProviderHttpError) {
        if (e.status === 401 || e.status === 403) return { ...base, latencyMs, ok: false, status: 'auth_failed', message: `Authentication failed (${e.status}). Check the API key.` };
        if (e.status === 429) return { ...base, latencyMs, ok: false, status: 'rate_limited', message: 'Rate limited or quota exhausted.' };
        if (e.status === 404) return { ...base, latencyMs, ok: false, status: 'misconfigured', message: 'Endpoint not found. Check the base URL (many servers need a /v1 suffix).' };
        return { ...base, latencyMs, ok: false, status: 'error', message: e.message };
      }
      const msg = (e as Error).message;
      return { ...base, latencyMs, ok: false, status: 'unreachable', message: /timeout|abort/i.test(msg) ? 'Timed out. Is the server running?' : `Unreachable: ${msg}` };
    }
  }

  async models(id: string): Promise<ModelInfo[]> {
    const p = this.get(id);
    return ADAPTERS[p.type].listModels(p, this.vault.get(`provider:${id}`), AbortSignal.timeout(15000));
  }

  /** Probes common local inference ports. Read-only GET requests to localhost. */
  async detectLocal(): Promise<Array<{ type: string; baseUrl: string; running: boolean; models: ModelInfo[] }>> {
    const probes: Array<{ type: ProviderType; baseUrl: string }> = [
      { type: 'ollama', baseUrl: 'http://127.0.0.1:11434' },
      { type: 'lmstudio', baseUrl: 'http://127.0.0.1:1234/v1' },
      { type: 'llamacpp', baseUrl: 'http://127.0.0.1:8080/v1' },
      { type: 'vllm', baseUrl: 'http://127.0.0.1:8000/v1' },
      { type: 'localai', baseUrl: 'http://127.0.0.1:8081/v1' },
    ];
    return Promise.all(probes.map(async (pr) => {
      try {
        const models = await ADAPTERS[pr.type].listModels({ ...PROVIDER_PRESETS[pr.type], baseUrl: pr.baseUrl } as unknown as ProviderConfig, null, AbortSignal.timeout(1500));
        return { ...pr, running: true, models };
      } catch {
        return { ...pr, running: false, models: [] };
      }
    }));
  }

  // ----------------------------------------------------------------- policy

  /** Enforces the Essence mode. Throws a recoverable error rather than silently using a different provider. */
  assertAllowed(p: ProviderConfig, meta: CallMeta): void {
    if (!p.enabled) throw new SeanceError('provider_disabled', `${p.name} is disabled.`);
    const mode = this.settings().essenceMode;
    const local = this.isLocal(p);
    if (mode === 'earthbound' && !local) {
      throw new SeanceError('essence_blocked', `Earthbound mode allows local intelligence only; ${p.name} is ${p.paid ? 'a paid' : 'a remote'} provider. Switch to Astral to authorise it.`);
    }
    if (mode === 'astral' && !local && !meta.explicit) {
      throw new SeanceError('essence_blocked', `Astral mode only sends to cloud providers you explicitly assigned. ${p.name} was not assigned to this task.`);
    }
  }

  private semaphore(p: ProviderConfig): Semaphore {
    let s = this.semaphores.get(p.id);
    if (!s) { s = new Semaphore(p.maxConcurrency); this.semaphores.set(p.id, s); }
    return s;
  }

  private async rateLimit(p: ProviderConfig, signal: AbortSignal): Promise<void> {
    if (!p.requestsPerMinute) return;
    const w = (this.minuteWindow.get(p.id) ?? []).filter((t) => Date.now() - t < 60_000);
    if (w.length >= p.requestsPerMinute) await sleep(60_000 - (Date.now() - w[0]!) + 50, signal);
    w.push(Date.now());
    this.minuteWindow.set(p.id, w);
  }

  // ----------------------------------------------------------------- calls

  /**
   * Streams a chat completion. Retries happen only before the first token is received, so partial output is never duplicated.
   * Falls back to the configured fallback provider only if policy allows it, and never silently to a paid provider.
   */
  async *stream(providerId: string, opts: CallOptions, meta: CallMeta, onFallback?: (from: string, to: string, reason: string) => void): AsyncGenerator<ChatEvent & { providerId?: string; model?: string }> {
    const p = this.get(providerId);
    let emitted = false;
    try {
      for await (const ev of this.streamOnce(p, opts, meta)) {
        emitted = true;
        yield ev;
      }
    } catch (e) {
      const err = e as Error & { code?: string };
      const fallbackable = err instanceof SeanceError ? ['provider_unavailable', 'rate_limited', 'quota_exhausted'].includes(err.code) : false;
      if (emitted || !fallbackable || !p.fallbackProviderId || opts.signal.aborted) throw e;
      const fb = this.list().find((x) => x.id === p.fallbackProviderId);
      if (!fb) throw e;
      const mode = this.settings().essenceMode;
      if (fb.paid && mode !== 'netherworld') {
        throw new SeanceError(err.code ?? 'provider_unavailable', `${err.message} Fallback to paid provider ${fb.name} is only automatic in Netherworld mode.`);
      }
      onFallback?.(p.name, fb.name, err.message);
      yield* this.streamOnce(fb, { ...opts, model: fb.defaultModel }, { ...meta, explicit: true });
    }
  }

  private async *streamOnce(p: ProviderConfig, opts: CallOptions, meta: CallMeta): AsyncGenerator<ChatEvent & { providerId?: string; model?: string }> {
    this.assertAllowed(p, meta);
    const model = opts.model || p.defaultModel;
    if (!model) throw new SeanceError('model_missing', `No model selected for ${p.name}.`, true);
    const key = this.vault.get(`provider:${p.id}`);
    if (PROVIDER_PRESETS[p.type].needsKey && !key) throw new SeanceError('auth_missing', `${p.name} has no API key configured.`);

    // Redact secrets before anything leaves the process, local or not.
    const messages = opts.messages.map((m) => ({ ...m, content: redactSecrets(m.content).text }));
    const promptText = messages.map((m) => m.content).join('\n');
    const estimatedIn = estimateTokens(promptText);
    if (estimatedIn > p.contextWindow) {
      throw new SeanceError('context_overflow', `The request (~${estimatedIn} tokens, estimated) exceeds ${p.name}'s configured context window of ${p.contextWindow}.`);
    }
    this.ledger.assertWithinBudget(p, this.settings(), estimatedIn);

    const release = await this.semaphore(p).acquire(opts.signal);
    const t0 = Date.now();
    let output = '';
    let usage: { input: number; output: number } | null = null;
    let ok = false;
    let error: string | null = null;
    try {
      await this.rateLimit(p, opts.signal);
      this.disclosures.record({
        workspaceId: meta.workspaceId, recipientType: 'provider', recipientId: p.id, recipientName: `${p.name} (${model})`, local: this.isLocal(p),
        summary: meta.purpose, files: meta.files, bytes: Buffer.byteLength(promptText),
      });
      for (let attempt = 0; ; attempt++) {
        const timeout = AbortSignal.timeout(p.timeoutMs);
        const signal = AbortSignal.any([opts.signal, timeout]);
        let started = false;
        try {
          const gen = ADAPTERS[p.type].chat(p, key, {
            model, messages, temperature: opts.temperature ?? p.temperature, maxTokens: opts.maxTokens ?? p.maxOutputTokens,
            tools: p.capabilities.toolCalling ? opts.tools : undefined, jsonMode: opts.jsonMode, signal,
          });
          for await (const ev of gen) {
            started = true;
            if (ev.type === 'text') output += ev.text;
            if (ev.type === 'done') usage = ev.usage;
            yield { ...ev, providerId: p.id, model };
          }
          ok = true;
          return;
        } catch (e) {
          if (opts.signal.aborted) {
            const reason = opts.signal.reason as { name?: string; message?: string } | undefined;
            // Caller-supplied deadlines (agent budgets) are timeouts, not user cancellations.
            if (reason?.name === 'TimeoutError') throw new SeanceError('timeout', `${p.name} did not finish within the agent's time limit. Local models can be slow on first load; raise the timeout in the Summoning Forge.`);
            if (reason instanceof SeanceError) throw reason;
            throw new SeanceError('cancelled', 'Cancelled');
          }
          if (timeout.aborted) throw new SeanceError('timeout', `${p.name} did not respond within ${Math.round(p.timeoutMs / 1000)} s.`);
          const http = e instanceof ProviderHttpError ? e : null;
          const retryable = !started && (http ? http.status === 429 || http.status >= 500 : true);
          if (retryable && attempt < p.retry.maxRetries) {
            await sleep(http?.retryAfterMs ?? p.retry.baseDelayMs * 2 ** attempt, opts.signal);
            continue;
          }
          throw classify(p, e as Error);
        }
      }
    } catch (e) {
      error = (e as Error).message;
      throw e;
    } finally {
      release();
      const inTok = usage?.input ?? estimatedIn;
      const outTok = usage?.output ?? estimateTokens(output);
      this.ledger.record(p, {
        providerId: p.id, model, agentId: meta.agentId, workspaceId: meta.workspaceId, executionId: meta.executionId, inputTokens: inTok, outputTokens: outTok,
        estimated: !usage, latencyMs: Date.now() - t0, ok, error, paid: p.paid,
      });
    }
  }

  /** Non-streaming convenience wrapper. */
  async complete(providerId: string, opts: CallOptions, meta: CallMeta): Promise<CallResult> {
    let text = '';
    let usage: { input: number; output: number } | null = null;
    let usedProvider = providerId;
    let usedModel = opts.model ?? '';
    const t0 = Date.now();
    for await (const ev of this.stream(providerId, opts, meta)) {
      if (ev.type === 'text') text += ev.text;
      if (ev.type === 'done') usage = ev.usage;
      if (ev.providerId) usedProvider = ev.providerId;
      if (ev.model) usedModel = ev.model;
    }
    const p = this.get(usedProvider);
    const input = usage?.input ?? estimateTokens(opts.messages.map((m) => m.content).join('\n'));
    const output = usage?.output ?? estimateTokens(text);
    return { text, usage: { input, output, estimated: !usage }, providerId: usedProvider, model: usedModel, costUsd: this.ledger.costOf(p, input, output), latencyMs: Date.now() - t0 };
  }

  /** Embeddings are only produced by local providers unless the user is in Netherworld mode. */
  async embed(providerId: string, model: string, texts: string[], signal: AbortSignal, meta: CallMeta): Promise<Float32Array[]> {
    const p = this.get(providerId);
    const adapter = ADAPTERS[p.type];
    if (!adapter.embed || !p.capabilities.embeddings) throw new SeanceError('unsupported', `${p.name} does not support embeddings.`);
    if (!this.isLocal(p) && this.settings().essenceMode !== 'netherworld') throw new SeanceError('essence_blocked', 'Cloud embeddings of workspace content require Netherworld mode.');
    this.assertAllowed(p, { ...meta, explicit: true });
    const t0 = Date.now();
    const vectors = await adapter.embed(p, this.vault.get(`provider:${p.id}`), model, texts.map((t) => redactSecrets(t).text), signal);
    const tokens = texts.reduce((n, t) => n + estimateTokens(t), 0);
    this.ledger.record(p, { providerId: p.id, model, agentId: null, workspaceId: meta.workspaceId, executionId: null, inputTokens: tokens, outputTokens: 0, estimated: true, latencyMs: Date.now() - t0, ok: true, error: null, paid: p.paid });
    if (!this.isLocal(p)) this.disclosures.record({ workspaceId: meta.workspaceId, recipientType: 'provider', recipientId: p.id, recipientName: `${p.name} (${model})`, local: false, summary: meta.purpose, files: meta.files, bytes: texts.reduce((n, t) => n + t.length, 0) });
    return vectors;
  }

  /** The first enabled local embedding-capable provider with an embedding model configured. */
  embeddingProvider(): ProviderConfig | null {
    return this.list().find((p) => p.enabled && p.embeddingModel && p.capabilities.embeddings && this.isLocal(p)) ?? null;
  }
}

function classify(p: ProviderConfig, e: Error): SeanceError {
  if (e instanceof SeanceError) return e;
  if (e instanceof ProviderHttpError) {
    if (e.status === 401 || e.status === 403) return new SeanceError('auth_failed', `${p.name}: authentication failed. Check the API key.`);
    if (e.status === 429) {
      const quota = /quota|insufficient|credit|billing/i.test(e.message);
      return new SeanceError(quota ? 'quota_exhausted' : 'rate_limited', `${p.name}: ${quota ? 'quota or credits exhausted' : 'rate limited'} (${e.message.slice(0, 200)}).`);
    }
    if (e.status === 404) return new SeanceError('model_missing', `${p.name}: endpoint or model not found (${e.message.slice(0, 200)}).`);
    if (e.status === 400 && /context|too long|maximum/i.test(e.message)) return new SeanceError('context_overflow', `${p.name}: request too long for the model's context window.`);
    if (e.status >= 500) return new SeanceError('provider_unavailable', `${p.name} is having problems (${e.status}).`);
    return new SeanceError('provider_error', `${p.name}: ${e.message.slice(0, 300)}`);
  }
  return new SeanceError('provider_unavailable', `${p.name} is unreachable: ${e.message}`);
}
