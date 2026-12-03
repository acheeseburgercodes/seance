import type { HardwareProfile, ModelRecommendation, ProviderCapabilities, ProviderType } from '@shared/types';

export interface ProviderPreset {
  type: ProviderType;
  label: string;
  baseUrl: string;
  local: boolean;
  needsKey: boolean;
  capabilities: ProviderCapabilities;
  suggestedModel: string;
  contextWindow: number;
  docs: string;
}

const caps = (c: Partial<ProviderCapabilities> = {}): ProviderCapabilities => ({ streaming: true, toolCalling: true, structuredOutput: true, multimodal: false, embeddings: false, ...c });

/** Defaults only. Users can override every field, including base URLs for self-hosted servers. */
export const PROVIDER_PRESETS: Record<ProviderType, ProviderPreset> = {
  openai: { type: 'openai', label: 'OpenAI', baseUrl: 'https://api.openai.com/v1', local: false, needsKey: true, capabilities: caps({ multimodal: true, embeddings: true }), suggestedModel: 'gpt-4o-mini', contextWindow: 128000, docs: 'https://platform.openai.com/docs/api-reference' },
  anthropic: { type: 'anthropic', label: 'Anthropic', baseUrl: 'https://api.anthropic.com/v1', local: false, needsKey: true, capabilities: caps({ structuredOutput: false, multimodal: true }), suggestedModel: 'claude-3-5-haiku-latest', contextWindow: 200000, docs: 'https://docs.anthropic.com/en/api' },
  gemini: { type: 'gemini', label: 'Google Gemini', baseUrl: 'https://generativelanguage.googleapis.com/v1beta', local: false, needsKey: true, capabilities: caps({ multimodal: true, embeddings: true }), suggestedModel: 'gemini-2.0-flash', contextWindow: 1000000, docs: 'https://ai.google.dev/api' },
  groq: { type: 'groq', label: 'Groq', baseUrl: 'https://api.groq.com/openai/v1', local: false, needsKey: true, capabilities: caps(), suggestedModel: 'llama-3.1-8b-instant', contextWindow: 131072, docs: 'https://console.groq.com/docs' },
  openrouter: { type: 'openrouter', label: 'OpenRouter', baseUrl: 'https://openrouter.ai/api/v1', local: false, needsKey: true, capabilities: caps(), suggestedModel: 'meta-llama/llama-3.1-8b-instruct', contextWindow: 131072, docs: 'https://openrouter.ai/docs' },
  deepseek: { type: 'deepseek', label: 'DeepSeek', baseUrl: 'https://api.deepseek.com/v1', local: false, needsKey: true, capabilities: caps(), suggestedModel: 'deepseek-chat', contextWindow: 65536, docs: 'https://api-docs.deepseek.com' },
  mistral: { type: 'mistral', label: 'Mistral', baseUrl: 'https://api.mistral.ai/v1', local: false, needsKey: true, capabilities: caps({ embeddings: true }), suggestedModel: 'mistral-small-latest', contextWindow: 32000, docs: 'https://docs.mistral.ai/api' },
  'openai-compatible': { type: 'openai-compatible', label: 'Custom OpenAI-compatible', baseUrl: 'http://127.0.0.1:8000/v1', local: false, needsKey: false, capabilities: caps({ toolCalling: false, structuredOutput: false }), suggestedModel: '', contextWindow: 8192, docs: '' },
  ollama: { type: 'ollama', label: 'Ollama', baseUrl: 'http://127.0.0.1:11434', local: true, needsKey: false, capabilities: caps({ embeddings: true }), suggestedModel: 'qwen2.5:3b', contextWindow: 8192, docs: 'https://github.com/ollama/ollama/blob/main/docs/api.md' },
  lmstudio: { type: 'lmstudio', label: 'LM Studio', baseUrl: 'http://127.0.0.1:1234/v1', local: true, needsKey: false, capabilities: caps({ embeddings: true }), suggestedModel: '', contextWindow: 8192, docs: 'https://lmstudio.ai/docs/app/api' },
  llamacpp: { type: 'llamacpp', label: 'llama.cpp server', baseUrl: 'http://127.0.0.1:8080/v1', local: true, needsKey: false, capabilities: caps({ toolCalling: false, embeddings: true }), suggestedModel: '', contextWindow: 8192, docs: 'https://github.com/ggml-org/llama.cpp/tree/master/tools/server' },
  localai: { type: 'localai', label: 'LocalAI', baseUrl: 'http://127.0.0.1:8080/v1', local: true, needsKey: false, capabilities: caps({ embeddings: true }), suggestedModel: '', contextWindow: 8192, docs: 'https://localai.io' },
  vllm: { type: 'vllm', label: 'vLLM', baseUrl: 'http://127.0.0.1:8000/v1', local: true, needsKey: false, capabilities: caps(), suggestedModel: '', contextWindow: 8192, docs: 'https://docs.vllm.ai' },
};

export function isLocalUrl(url: string): boolean {
  try {
    const h = new URL(url).hostname;
    return h === 'localhost' || h === '127.0.0.1' || h === '::1' || h === '[::1]' || /^10\.|^192\.168\.|^172\.(1[6-9]|2\d|3[01])\./.test(h);
  } catch {
    return false;
  }
}

/** Curated Ollama models with approximate download sizes (Q4 quantisations as served by the Ollama library). */
const OLLAMA_MODELS: Array<{ model: string; label: string; sizeGb: number; purpose: string; minRamGb: number }> = [
  { model: 'qwen2.5:1.5b', label: 'Qwen 2.5 1.5B', sizeGb: 1.0, purpose: 'Routing, classification, short summaries', minRamGb: 4 },
  { model: 'llama3.2:3b', label: 'Llama 3.2 3B', sizeGb: 2.0, purpose: 'Everyday explanations; supports tool calling', minRamGb: 8 },
  { model: 'qwen2.5:3b', label: 'Qwen 2.5 3B', sizeGb: 1.9, purpose: 'Balanced teaching and JSON output on small GPUs', minRamGb: 8 },
  { model: 'qwen2.5-coder:3b', label: 'Qwen 2.5 Coder 3B', sizeGb: 1.9, purpose: 'Code explanation on 4 GB GPUs', minRamGb: 8 },
  { model: 'qwen2.5:7b', label: 'Qwen 2.5 7B', sizeGb: 4.7, purpose: 'Better reasoning; spills to RAM on 4 GB GPUs', minRamGb: 12 },
  { model: 'llama3.1:8b', label: 'Llama 3.1 8B', sizeGb: 4.9, purpose: 'Stronger general model; slower without 6 GB+ VRAM', minRamGb: 14 },
  { model: 'qwen2.5-coder:7b', label: 'Qwen 2.5 Coder 7B', sizeGb: 4.7, purpose: 'Architecture analysis', minRamGb: 12 },
  { model: 'nomic-embed-text', label: 'Nomic Embed Text', sizeGb: 0.27, purpose: 'Local semantic search embeddings', minRamGb: 2 },
];

export function recommendModels(hw: HardwareProfile): ModelRecommendation[] {
  const vram = Math.max(0, ...hw.gpus.map((g) => g.vramGb ?? 0));
  return OLLAMA_MODELS.map((m) => {
    const needsGb = m.sizeGb * 1.25 + 0.5; // weights + KV cache at a modest context
    let fits: ModelRecommendation['fits'];
    let reason: string;
    if (hw.totalRamGb < m.minRamGb) { fits = 'too_large'; reason = `Needs about ${m.minRamGb} GB RAM; this machine has ${hw.totalRamGb.toFixed(0)} GB.`; }
    else if (vram >= needsGb) { fits = 'comfortable'; reason = `Fits in ${vram.toFixed(1)} GB of GPU memory.`; }
    else if (vram > 0) { fits = 'tight'; reason = `Larger than ${vram.toFixed(1)} GB VRAM, so part runs on CPU. Expect slower replies.`; }
    else { fits = m.sizeGb <= 2 ? 'tight' : 'too_large'; reason = 'No dedicated GPU detected; runs on CPU.'; }
    return { model: m.model, label: m.label, sizeGb: m.sizeGb, purpose: m.purpose, fits, reason };
  });
}
