import type { ModelInfo, ProviderConfig } from '@shared/types';
import { ensureOk, joinUrl, sseData, type ChatEvent, type ChatMessage, type ChatRequest, type ProviderAdapter, type ToolCall } from './types';

function headers(cfg: ProviderConfig, key: string | null): Record<string, string> {
  const h: Record<string, string> = { 'Content-Type': 'application/json' };
  if (key) h.Authorization = `Bearer ${key}`;
  if (cfg.type === 'openrouter') { h['HTTP-Referer'] = 'https://github.com/seance-app/seance'; h['X-Title'] = 'SEANCE'; }
  return h;
}

function toWire(m: ChatMessage): Record<string, unknown> {
  if (m.role === 'tool') return { role: 'tool', tool_call_id: m.toolCallId, content: m.content };
  if (m.role === 'assistant' && m.toolCalls?.length) {
    return { role: 'assistant', content: m.content || null, tool_calls: m.toolCalls.map((c) => ({ id: c.id, type: 'function', function: { name: c.name, arguments: c.arguments } })) };
  }
  return { role: m.role, content: m.content };
}

/** One adapter for every server speaking the OpenAI Chat Completions protocol. */
export const openAICompatibleAdapter: ProviderAdapter = {
  async listModels(cfg, key, signal) {
    const res = await ensureOk(await fetch(joinUrl(cfg.baseUrl, 'models'), { headers: headers(cfg, key), signal }));
    const body = (await res.json()) as { data?: Array<{ id: string; context_length?: number; max_model_len?: number; name?: string }> };
    return (body.data ?? []).map((m): ModelInfo => ({ id: m.id, name: m.name ?? m.id, contextWindow: m.context_length ?? m.max_model_len }));
  },

  async *chat(cfg, key, req): AsyncGenerator<ChatEvent> {
    const body: Record<string, unknown> = {
      model: req.model,
      messages: req.messages.map(toWire),
      temperature: req.temperature ?? cfg.temperature,
      max_tokens: req.maxTokens ?? cfg.maxOutputTokens,
      stream: cfg.capabilities.streaming,
    };
    if (cfg.capabilities.streaming && cfg.type !== 'mistral') body.stream_options = { include_usage: true };
    if (req.tools?.length && cfg.capabilities.toolCalling) {
      body.tools = req.tools.map((t) => ({ type: 'function', function: { name: t.name, description: t.description, parameters: t.parameters } }));
    }
    if (req.jsonMode && cfg.capabilities.structuredOutput) body.response_format = { type: 'json_object' };
    const res = await ensureOk(await fetch(joinUrl(cfg.baseUrl, 'chat/completions'), { method: 'POST', headers: headers(cfg, key), body: JSON.stringify(body), signal: req.signal }));

    if (!cfg.capabilities.streaming) {
      const j = (await res.json()) as { choices: Array<{ message: { content: string | null; tool_calls?: Array<{ id: string; function: { name: string; arguments: string } }> }; finish_reason: string }>; usage?: { prompt_tokens: number; completion_tokens: number } };
      const c = j.choices[0];
      if (c?.message.content) yield { type: 'text', text: c.message.content };
      if (c?.message.tool_calls?.length) yield { type: 'tool_calls', calls: c.message.tool_calls.map((t) => ({ id: t.id, name: t.function.name, arguments: t.function.arguments })) };
      yield { type: 'done', finishReason: c?.finish_reason ?? 'stop', usage: j.usage ? { input: j.usage.prompt_tokens, output: j.usage.completion_tokens } : null };
      return;
    }

    const calls = new Map<number, ToolCall>();
    let finish = 'stop';
    let usage: { input: number; output: number } | null = null;
    for await (const { data } of sseData(res, req.signal)) {
      if (data === '[DONE]') break;
      let chunk: { choices?: Array<{ delta?: { content?: string | null; tool_calls?: Array<{ index: number; id?: string; function?: { name?: string; arguments?: string } }> }; finish_reason?: string | null }>; usage?: { prompt_tokens: number; completion_tokens: number } | null; error?: { message: string } };
      try { chunk = JSON.parse(data); } catch { continue; }
      if (chunk.error) throw new Error(chunk.error.message);
      if (chunk.usage) usage = { input: chunk.usage.prompt_tokens, output: chunk.usage.completion_tokens };
      const choice = chunk.choices?.[0];
      if (!choice) continue;
      if (choice.delta?.content) yield { type: 'text', text: choice.delta.content };
      for (const tc of choice.delta?.tool_calls ?? []) {
        const cur = calls.get(tc.index) ?? { id: tc.id ?? `call_${tc.index}`, name: '', arguments: '' };
        if (tc.id) cur.id = tc.id;
        if (tc.function?.name) cur.name += tc.function.name;
        if (tc.function?.arguments) cur.arguments += tc.function.arguments;
        calls.set(tc.index, cur);
      }
      if (choice.finish_reason) finish = choice.finish_reason;
    }
    if (calls.size) yield { type: 'tool_calls', calls: [...calls.values()] };
    yield { type: 'done', finishReason: finish, usage };
  },

  async embed(cfg, key, model, texts, signal) {
    const res = await ensureOk(await fetch(joinUrl(cfg.baseUrl, 'embeddings'), { method: 'POST', headers: headers(cfg, key), body: JSON.stringify({ model, input: texts }), signal }));
    const j = (await res.json()) as { data: Array<{ embedding: number[]; index: number }> };
    return j.data.sort((a, b) => a.index - b.index).map((d) => Float32Array.from(d.embedding));
  },
};
