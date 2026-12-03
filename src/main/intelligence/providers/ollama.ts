import { existsSync } from 'node:fs';
import { join } from 'node:path';
import type { ModelInfo, OllamaStatus, PullProgress } from '@shared/types';
import { ensureOk, joinUrl, ndjson, type ChatEvent, type ChatMessage, type ProviderAdapter, type ToolCall } from './types';

const root = (baseUrl: string) => baseUrl.replace(/\/v1\/?$/, '').replace(/\/+$/, '');

function toOllama(m: ChatMessage): Record<string, unknown> {
  if (m.role === 'assistant' && m.toolCalls?.length) {
    return { role: 'assistant', content: m.content, tool_calls: m.toolCalls.map((c) => ({ function: { name: c.name, arguments: safe(c.arguments) } })) };
  }
  if (m.role === 'tool') return { role: 'tool', content: m.content, tool_name: m.name };
  return { role: m.role, content: m.content };
}
const safe = (s: string): unknown => { try { return JSON.parse(s || '{}'); } catch { return {}; } };

/** Native Ollama API: lets us set num_ctx per request and read exact token counts. */
export const ollamaAdapter: ProviderAdapter = {
  async listModels(cfg, _key, signal) {
    const res = await ensureOk(await fetch(joinUrl(root(cfg.baseUrl), 'api/tags'), { signal }));
    const j = (await res.json()) as { models: Array<{ name: string; size: number; modified_at: string; details?: { family?: string; parameter_size?: string; quantization_level?: string } }> };
    return j.models.map((m): ModelInfo => ({
      id: m.name, name: m.name, sizeBytes: m.size, modified: m.modified_at, family: m.details?.family,
      parameterSize: m.details?.parameter_size, quantization: m.details?.quantization_level,
    }));
  },

  async *chat(cfg, _key, req): AsyncGenerator<ChatEvent> {
    const body: Record<string, unknown> = {
      model: req.model,
      messages: req.messages.map(toOllama),
      stream: true,
      options: { temperature: req.temperature ?? cfg.temperature, num_predict: req.maxTokens ?? cfg.maxOutputTokens, num_ctx: cfg.contextWindow },
    };
    if (req.jsonMode) body.format = 'json';
    if (req.tools?.length && cfg.capabilities.toolCalling) {
      body.tools = req.tools.map((t) => ({ type: 'function', function: { name: t.name, description: t.description, parameters: t.parameters } }));
    }
    const res = await ensureOk(await fetch(joinUrl(root(cfg.baseUrl), 'api/chat'), { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal: req.signal }));
    const calls: ToolCall[] = [];
    for await (const raw of ndjson(res, req.signal)) {
      const ev = raw as { message?: { content?: string; tool_calls?: Array<{ function: { name: string; arguments: unknown } }> }; done?: boolean; done_reason?: string; prompt_eval_count?: number; eval_count?: number; error?: string };
      if (ev.error) throw new Error(ev.error);
      if (ev.message?.content) yield { type: 'text', text: ev.message.content };
      for (const tc of ev.message?.tool_calls ?? []) calls.push({ id: `call_${calls.length}`, name: tc.function.name, arguments: JSON.stringify(tc.function.arguments ?? {}) });
      if (ev.done) {
        if (calls.length) yield { type: 'tool_calls', calls };
        yield { type: 'done', finishReason: ev.done_reason ?? 'stop', usage: { input: ev.prompt_eval_count ?? 0, output: ev.eval_count ?? 0 } };
        return;
      }
    }
  },

  async embed(cfg, _key, model, texts, signal) {
    const res = await ensureOk(await fetch(joinUrl(root(cfg.baseUrl), 'api/embed'), { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ model, input: texts }), signal }));
    const j = (await res.json()) as { embeddings: number[][] };
    return j.embeddings.map((e) => Float32Array.from(e));
  },
};

/** Locates an Ollama installation on disk without running it. */
export function findOllamaInstall(): string | null {
  const candidates = [
    process.env.LOCALAPPDATA && join(process.env.LOCALAPPDATA, 'Programs', 'Ollama', 'ollama.exe'),
    process.env.ProgramFiles && join(process.env.ProgramFiles, 'Ollama', 'ollama.exe'),
    '/usr/local/bin/ollama', '/usr/bin/ollama', '/opt/homebrew/bin/ollama', '/Applications/Ollama.app',
  ].filter((p): p is string => !!p);
  for (const dir of (process.env.PATH ?? '').split(process.platform === 'win32' ? ';' : ':')) {
    if (dir) candidates.push(join(dir, process.platform === 'win32' ? 'ollama.exe' : 'ollama'));
  }
  return candidates.find((p) => existsSync(p)) ?? null;
}

export async function ollamaStatus(baseUrl = 'http://127.0.0.1:11434'): Promise<OllamaStatus> {
  const installPath = findOllamaInstall();
  const base = root(baseUrl);
  try {
    const signal = AbortSignal.timeout(2500);
    const v = (await (await ensureOk(await fetch(joinUrl(base, 'api/version'), { signal }))).json()) as { version: string };
    const models = await ollamaAdapter.listModels({ baseUrl: base } as never, null, AbortSignal.timeout(4000));
    return { installed: true, installPath, running: true, version: v.version, baseUrl: base, models, message: models.length ? `${models.length} model(s) installed` : 'Running, but no models are installed yet.' };
  } catch {
    return {
      installed: !!installPath, installPath, running: false, version: null, baseUrl: base, models: [],
      message: installPath ? 'Ollama is installed but its server is not running. Start the Ollama app, or run "ollama serve".' : 'Ollama was not found. Install it from https://ollama.com/download, then reopen this wizard.',
    };
  }
}

/** Streams real pull progress from Ollama's /api/pull. Only called after explicit user confirmation. */
export async function pullModel(baseUrl: string, model: string, signal: AbortSignal, onProgress: (p: PullProgress) => void): Promise<void> {
  const res = await ensureOk(await fetch(joinUrl(root(baseUrl), 'api/pull'), { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ model, stream: true }), signal }));
  for await (const raw of ndjson(res, signal)) {
    const ev = raw as { status?: string; completed?: number; total?: number; error?: string };
    if (ev.error) { onProgress({ model, status: 'error', completed: null, total: null, done: true, error: ev.error }); return; }
    onProgress({ model, status: ev.status ?? '', completed: ev.completed ?? null, total: ev.total ?? null, done: ev.status === 'success' });
  }
}
