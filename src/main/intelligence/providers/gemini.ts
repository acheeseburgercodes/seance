import type { ModelInfo } from '@shared/types';
import { ensureOk, joinUrl, sseData, type ChatEvent, type ChatMessage, type ProviderAdapter, type ToolCall } from './types';

function toGemini(messages: ChatMessage[]) {
  const system = messages.filter((m) => m.role === 'system').map((m) => m.content).join('\n\n');
  const contents: Array<Record<string, unknown>> = [];
  for (const m of messages) {
    if (m.role === 'system') continue;
    if (m.role === 'tool') {
      contents.push({ role: 'user', parts: [{ functionResponse: { name: m.name ?? 'tool', response: { content: m.content } } }] });
    } else if (m.role === 'assistant') {
      const parts: Array<Record<string, unknown>> = [];
      if (m.content) parts.push({ text: m.content });
      for (const c of m.toolCalls ?? []) parts.push({ functionCall: { name: c.name, args: safe(c.arguments) } });
      contents.push({ role: 'model', parts });
    } else {
      contents.push({ role: 'user', parts: [{ text: m.content }] });
    }
  }
  return { system, contents };
}
const safe = (s: string): unknown => { try { return JSON.parse(s || '{}'); } catch { return {}; } };

/** Google Gemini via the Generative Language REST API. The API key travels in a header, never in the URL. */
export const geminiAdapter: ProviderAdapter = {
  async listModels(cfg, key, signal) {
    const res = await ensureOk(await fetch(joinUrl(cfg.baseUrl, 'models?pageSize=200'), { headers: { 'x-goog-api-key': key ?? '' }, signal }));
    const j = (await res.json()) as { models: Array<{ name: string; displayName?: string; inputTokenLimit?: number; supportedGenerationMethods?: string[] }> };
    return j.models
      .filter((m) => m.supportedGenerationMethods?.includes('generateContent') || m.supportedGenerationMethods?.includes('embedContent'))
      .map((m): ModelInfo => ({ id: m.name.replace(/^models\//, ''), name: m.displayName ?? m.name, contextWindow: m.inputTokenLimit }));
  },

  async *chat(cfg, key, req): AsyncGenerator<ChatEvent> {
    const { system, contents } = toGemini(req.messages);
    const body: Record<string, unknown> = {
      contents,
      generationConfig: { temperature: req.temperature ?? cfg.temperature, maxOutputTokens: req.maxTokens ?? cfg.maxOutputTokens, ...(req.jsonMode ? { responseMimeType: 'application/json' } : {}) },
    };
    if (system) body.systemInstruction = { parts: [{ text: system }] };
    if (req.tools?.length && cfg.capabilities.toolCalling) body.tools = [{ functionDeclarations: req.tools.map((t) => ({ name: t.name, description: t.description, parameters: t.parameters })) }];
    const url = joinUrl(cfg.baseUrl, `models/${encodeURIComponent(req.model)}:streamGenerateContent?alt=sse`);
    const res = await ensureOk(await fetch(url, { method: 'POST', headers: { 'x-goog-api-key': key ?? '', 'content-type': 'application/json' }, body: JSON.stringify(body), signal: req.signal }));
    const calls: ToolCall[] = [];
    let usage: { input: number; output: number } | null = null;
    let finish = 'stop';
    for await (const { data } of sseData(res, req.signal)) {
      let ev: { candidates?: Array<{ content?: { parts?: Array<{ text?: string; functionCall?: { name: string; args: unknown } }> }; finishReason?: string }>; usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number } };
      try { ev = JSON.parse(data); } catch { continue; }
      for (const p of ev.candidates?.[0]?.content?.parts ?? []) {
        if (p.text) yield { type: 'text', text: p.text };
        if (p.functionCall) calls.push({ id: `call_${calls.length}`, name: p.functionCall.name, arguments: JSON.stringify(p.functionCall.args ?? {}) });
      }
      if (ev.candidates?.[0]?.finishReason) finish = ev.candidates[0].finishReason.toLowerCase();
      if (ev.usageMetadata) usage = { input: ev.usageMetadata.promptTokenCount ?? 0, output: ev.usageMetadata.candidatesTokenCount ?? 0 };
    }
    if (calls.length) yield { type: 'tool_calls', calls };
    yield { type: 'done', finishReason: finish, usage };
  },

  async embed(cfg, key, model, texts, signal) {
    const url = joinUrl(cfg.baseUrl, `models/${encodeURIComponent(model)}:batchEmbedContents`);
    const res = await ensureOk(await fetch(url, {
      method: 'POST', headers: { 'x-goog-api-key': key ?? '', 'content-type': 'application/json' }, signal,
      body: JSON.stringify({ requests: texts.map((t) => ({ model: `models/${model}`, content: { parts: [{ text: t }] } })) }),
    }));
    const j = (await res.json()) as { embeddings: Array<{ values: number[] }> };
    return j.embeddings.map((e) => Float32Array.from(e.values));
  },
};
