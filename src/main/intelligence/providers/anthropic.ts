import type { ModelInfo } from '@shared/types';
import { ensureOk, joinUrl, sseData, type ChatEvent, type ChatMessage, type ProviderAdapter, type ToolCall } from './types';

const VERSION = '2023-06-01';

function toAnthropic(messages: ChatMessage[]): { system: string; messages: Array<Record<string, unknown>> } {
  const system = messages.filter((m) => m.role === 'system').map((m) => m.content).join('\n\n');
  const out: Array<Record<string, unknown>> = [];
  for (const m of messages) {
    if (m.role === 'system') continue;
    if (m.role === 'tool') {
      out.push({ role: 'user', content: [{ type: 'tool_result', tool_use_id: m.toolCallId, content: m.content }] });
    } else if (m.role === 'assistant' && m.toolCalls?.length) {
      out.push({
        role: 'assistant',
        content: [
          ...(m.content ? [{ type: 'text', text: m.content }] : []),
          ...m.toolCalls.map((c) => ({ type: 'tool_use', id: c.id, name: c.name, input: safeJson(c.arguments) })),
        ],
      });
    } else {
      out.push({ role: m.role, content: m.content });
    }
  }
  return { system, messages: out };
}

const safeJson = (s: string): unknown => { try { return JSON.parse(s || '{}'); } catch { return {}; } };

export const anthropicAdapter: ProviderAdapter = {
  async listModels(cfg, key, signal) {
    const res = await ensureOk(await fetch(joinUrl(cfg.baseUrl, 'models?limit=100'), { headers: { 'x-api-key': key ?? '', 'anthropic-version': VERSION }, signal }));
    const j = (await res.json()) as { data: Array<{ id: string; display_name?: string }> };
    return j.data.map((m): ModelInfo => ({ id: m.id, name: m.display_name ?? m.id }));
  },

  async *chat(cfg, key, req): AsyncGenerator<ChatEvent> {
    const { system, messages } = toAnthropic(req.messages);
    const body: Record<string, unknown> = {
      model: req.model, system: system || undefined, messages, max_tokens: req.maxTokens ?? cfg.maxOutputTokens,
      temperature: req.temperature ?? cfg.temperature, stream: true,
    };
    if (req.tools?.length && cfg.capabilities.toolCalling) body.tools = req.tools.map((t) => ({ name: t.name, description: t.description, input_schema: t.parameters }));
    const res = await ensureOk(await fetch(joinUrl(cfg.baseUrl, 'messages'), {
      method: 'POST', headers: { 'x-api-key': key ?? '', 'anthropic-version': VERSION, 'content-type': 'application/json' }, body: JSON.stringify(body), signal: req.signal,
    }));
    const blocks = new Map<number, ToolCall>();
    let input = 0, output = 0, finish = 'stop';
    for await (const { data } of sseData(res, req.signal)) {
      let ev: { type: string; index?: number; delta?: { type?: string; text?: string; partial_json?: string; stop_reason?: string }; content_block?: { type: string; id?: string; name?: string }; message?: { usage?: { input_tokens: number; output_tokens: number } }; usage?: { output_tokens: number }; error?: { message: string } };
      try { ev = JSON.parse(data); } catch { continue; }
      switch (ev.type) {
        case 'message_start': input = ev.message?.usage?.input_tokens ?? 0; output = ev.message?.usage?.output_tokens ?? 0; break;
        case 'content_block_start':
          if (ev.content_block?.type === 'tool_use') blocks.set(ev.index!, { id: ev.content_block.id!, name: ev.content_block.name!, arguments: '' });
          break;
        case 'content_block_delta':
          if (ev.delta?.type === 'text_delta' && ev.delta.text) yield { type: 'text', text: ev.delta.text };
          if (ev.delta?.type === 'input_json_delta') { const b = blocks.get(ev.index!); if (b) b.arguments += ev.delta.partial_json ?? ''; }
          break;
        case 'message_delta':
          if (ev.usage) output = ev.usage.output_tokens;
          if (ev.delta?.stop_reason) finish = ev.delta.stop_reason;
          break;
        case 'error': throw new Error(ev.error?.message ?? 'Anthropic stream error');
        default: break;
      }
    }
    if (blocks.size) yield { type: 'tool_calls', calls: [...blocks.values()] };
    yield { type: 'done', finishReason: finish, usage: { input, output } };
  },
};
