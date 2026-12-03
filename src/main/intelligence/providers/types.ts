import type { ModelInfo, ProviderConfig } from '@shared/types';

export interface ToolCall { id: string; name: string; arguments: string }

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant' | 'tool';
  content: string;
  toolCallId?: string;
  toolCalls?: ToolCall[];
  name?: string;
}

export interface ToolSpec {
  name: string;
  description: string;
  parameters: Record<string, unknown>;
}

export interface ChatRequest {
  model: string;
  messages: ChatMessage[];
  temperature?: number;
  maxTokens?: number;
  tools?: ToolSpec[];
  jsonMode?: boolean;
  signal: AbortSignal;
}

export type ChatEvent =
  | { type: 'text'; text: string }
  | { type: 'tool_calls'; calls: ToolCall[] }
  | { type: 'done'; finishReason: string; usage: { input: number; output: number } | null };

export interface ProviderAdapter {
  listModels(cfg: ProviderConfig, apiKey: string | null, signal: AbortSignal): Promise<ModelInfo[]>;
  chat(cfg: ProviderConfig, apiKey: string | null, req: ChatRequest): AsyncGenerator<ChatEvent>;
  embed?(cfg: ProviderConfig, apiKey: string | null, model: string, texts: string[], signal: AbortSignal): Promise<Float32Array[]>;
}

export class ProviderHttpError extends Error {
  constructor(public readonly status: number, message: string, public readonly retryAfterMs: number | null = null) {
    super(message);
  }
}

/** Reads a fetch Response body as Server-Sent Events, yielding each `data:` payload. */
export async function* sseData(res: Response, signal: AbortSignal): AsyncGenerator<{ event: string | null; data: string }> {
  if (!res.body) return;
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buf = '';
  let event: string | null = null;
  let data: string[] = [];
  try {
    while (true) {
      if (signal.aborted) throw new DOMException('Aborted', 'AbortError');
      const { done, value } = await reader.read();
      if (done) break;
      buf += decoder.decode(value, { stream: true });
      let idx: number;
      while ((idx = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, idx).replace(/\r$/, '');
        buf = buf.slice(idx + 1);
        if (line === '') {
          if (data.length) yield { event, data: data.join('\n') };
          event = null;
          data = [];
        } else if (line.startsWith(':')) {
          // comment / keepalive
        } else if (line.startsWith('event:')) {
          event = line.slice(6).trim();
        } else if (line.startsWith('data:')) {
          data.push(line.slice(5).replace(/^ /, ''));
        }
      }
    }
    if (data.length) yield { event, data: data.join('\n') };
  } finally {
    reader.releaseLock();
  }
}

/** Reads newline-delimited JSON (Ollama native streaming). */
export async function* ndjson(res: Response, signal: AbortSignal): AsyncGenerator<unknown> {
  if (!res.body) return;
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buf = '';
  try {
    while (true) {
      if (signal.aborted) throw new DOMException('Aborted', 'AbortError');
      const { done, value } = await reader.read();
      if (done) break;
      buf += decoder.decode(value, { stream: true });
      let idx: number;
      while ((idx = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, idx).trim();
        buf = buf.slice(idx + 1);
        if (line) yield JSON.parse(line);
      }
    }
    if (buf.trim()) yield JSON.parse(buf);
  } finally {
    reader.releaseLock();
  }
}

export async function ensureOk(res: Response): Promise<Response> {
  if (res.ok) return res;
  let detail = '';
  try {
    const body = await res.text();
    detail = body.slice(0, 500);
    const parsed = JSON.parse(body) as { error?: { message?: string } | string; message?: string };
    detail = (typeof parsed.error === 'string' ? parsed.error : parsed.error?.message) ?? parsed.message ?? detail;
  } catch { /* keep raw text */ }
  const ra = res.headers.get('retry-after');
  const retryAfterMs = ra ? (Number.isFinite(Number(ra)) ? Number(ra) * 1000 : Math.max(0, Date.parse(ra) - Date.now())) : null;
  throw new ProviderHttpError(res.status, `HTTP ${res.status}: ${detail || res.statusText}`, retryAfterMs);
}

export function joinUrl(base: string, path: string): string {
  return `${base.replace(/\/+$/, '')}/${path.replace(/^\/+/, '')}`;
}
