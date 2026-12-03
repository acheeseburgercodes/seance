import type { ProviderCapabilities, ProviderConfig, ProviderType } from '@shared/types';

export type ProviderDraft = Omit<ProviderConfig, 'id' | 'hasCredential' | 'createdAt'>;

/** Renderer copy of provider defaults (no secrets). Mirrors src/main/intelligence/providers/catalog.ts. */
export const PRESETS: Record<ProviderType, { label: string; baseUrl: string; local: boolean; needsKey: boolean; model: string; ctx: number; caps: ProviderCapabilities; keyHint?: string }> = {
  ollama: { label: 'Ollama', baseUrl: 'http://127.0.0.1:11434', local: true, needsKey: false, model: 'qwen2.5:3b', ctx: 8192, caps: { streaming: true, toolCalling: true, structuredOutput: true, multimodal: false, embeddings: true } },
  lmstudio: { label: 'LM Studio', baseUrl: 'http://127.0.0.1:1234/v1', local: true, needsKey: false, model: '', ctx: 8192, caps: { streaming: true, toolCalling: true, structuredOutput: true, multimodal: false, embeddings: true } },
  llamacpp: { label: 'llama.cpp server', baseUrl: 'http://127.0.0.1:8080/v1', local: true, needsKey: false, model: '', ctx: 8192, caps: { streaming: true, toolCalling: false, structuredOutput: true, multimodal: false, embeddings: true } },
  localai: { label: 'LocalAI', baseUrl: 'http://127.0.0.1:8080/v1', local: true, needsKey: false, model: '', ctx: 8192, caps: { streaming: true, toolCalling: true, structuredOutput: true, multimodal: false, embeddings: true } },
  vllm: { label: 'vLLM', baseUrl: 'http://127.0.0.1:8000/v1', local: true, needsKey: false, model: '', ctx: 8192, caps: { streaming: true, toolCalling: true, structuredOutput: true, multimodal: false, embeddings: false } },
  'openai-compatible': { label: 'Custom OpenAI-compatible', baseUrl: 'http://127.0.0.1:8000/v1', local: false, needsKey: false, model: '', ctx: 8192, caps: { streaming: true, toolCalling: false, structuredOutput: false, multimodal: false, embeddings: false } },
  openai: { label: 'OpenAI', baseUrl: 'https://api.openai.com/v1', local: false, needsKey: true, model: 'gpt-4o-mini', ctx: 128000, caps: { streaming: true, toolCalling: true, structuredOutput: true, multimodal: true, embeddings: true }, keyHint: 'sk-…' },
  anthropic: { label: 'Anthropic', baseUrl: 'https://api.anthropic.com/v1', local: false, needsKey: true, model: 'claude-3-5-haiku-latest', ctx: 200000, caps: { streaming: true, toolCalling: true, structuredOutput: false, multimodal: true, embeddings: false }, keyHint: 'sk-ant-…' },
  gemini: { label: 'Google Gemini', baseUrl: 'https://generativelanguage.googleapis.com/v1beta', local: false, needsKey: true, model: 'gemini-2.0-flash', ctx: 1000000, caps: { streaming: true, toolCalling: true, structuredOutput: true, multimodal: true, embeddings: true }, keyHint: 'AIza…' },
  groq: { label: 'Groq', baseUrl: 'https://api.groq.com/openai/v1', local: false, needsKey: true, model: 'llama-3.1-8b-instant', ctx: 131072, caps: { streaming: true, toolCalling: true, structuredOutput: true, multimodal: false, embeddings: false }, keyHint: 'gsk_…' },
  openrouter: { label: 'OpenRouter', baseUrl: 'https://openrouter.ai/api/v1', local: false, needsKey: true, model: 'meta-llama/llama-3.1-8b-instruct', ctx: 131072, caps: { streaming: true, toolCalling: true, structuredOutput: true, multimodal: false, embeddings: false }, keyHint: 'sk-or-…' },
  deepseek: { label: 'DeepSeek', baseUrl: 'https://api.deepseek.com/v1', local: false, needsKey: true, model: 'deepseek-chat', ctx: 65536, caps: { streaming: true, toolCalling: true, structuredOutput: true, multimodal: false, embeddings: false } },
  mistral: { label: 'Mistral', baseUrl: 'https://api.mistral.ai/v1', local: false, needsKey: true, model: 'mistral-small-latest', ctx: 32000, caps: { streaming: true, toolCalling: true, structuredOutput: true, multimodal: false, embeddings: true } },
};

export function providerDraft(type: ProviderType, overrides: Partial<{ name: string; baseUrl: string; defaultModel: string; embeddingModel: string | null; contextWindow: number }> = {}): ProviderDraft {
  const p = PRESETS[type];
  return {
    type, name: overrides.name ?? p.label, baseUrl: overrides.baseUrl ?? p.baseUrl, defaultModel: overrides.defaultModel ?? p.model,
    embeddingModel: overrides.embeddingModel ?? null, contextWindow: overrides.contextWindow ?? p.ctx, maxOutputTokens: p.local ? 1024 : 2048,
    temperature: 0.3, timeoutMs: p.local ? 300_000 : 120_000, capabilities: { ...p.caps }, maxConcurrency: p.local ? 1 : 4,
    requestsPerMinute: null, tokensPerMinute: null, retry: { maxRetries: 2, baseDelayMs: 800 }, fallbackProviderId: null, paid: !p.local && type !== 'openai-compatible',
    pricing: null, budget: { dailyUsd: null, monthlyUsd: null, dailyTokens: null }, enabled: true,
  };
}
