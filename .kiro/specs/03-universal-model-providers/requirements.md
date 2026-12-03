# Requirements: Universal Model Providers

SÉANCE must work with any model the user has: local servers (Ollama, LM Studio, llama.cpp, LocalAI, vLLM),
cloud APIs (OpenAI, Anthropic, Gemini, Groq, OpenRouter, DeepSeek, Mistral) and any OpenAI-compatible
endpoint, under explicit privacy and spend rules (the Essence modes).

## User stories

1. As a user with no model, I want deterministic agents to keep working offline.
2. As a user, I want SÉANCE to find local model servers and recommend Ollama models that fit my hardware.
3. As a user, I want to connect a cloud provider with my own API key and see clear health errors.
4. As a cost-conscious user, I want hard daily/monthly budgets and an honest usage ledger.
5. As a privacy-conscious user, I want local-only operation by default.

## Acceptance criteria

### Configuration
- WHEN a provider is saved THE SYSTEM SHALL store its config as JSON and its API key only in the vault, and
  SHALL never return the key to the renderer (only `hasCredential`).
- WHEN a provider sets itself as its own fallback THE SYSTEM SHALL clear the fallback.

### Health and discovery
- WHEN the user tests a provider THE SYSTEM SHALL report one of `healthy`, `auth_failed`, `unreachable`,
  `misconfigured`, `model_missing`, `rate_limited`, `error` with latency and model list.
- WHEN a provider that needs a key has none THE SYSTEM SHALL report `misconfigured` and note that consumer
  chat subscriptions do not include API access.
- WHEN local detection runs THE SYSTEM SHALL probe only localhost ports 11434, 1234, 8080, 8000 and 8081 with
  read-only requests and a 1.5 s timeout.
- WHEN hardware is detected THE SYSTEM SHALL rate each curated Ollama model as `comfortable`, `tight` or
  `too_large` with a reason.
- WHEN the user downloads an Ollama model THE SYSTEM SHALL require `confirmed: true` in the IPC input and
  stream real pull progress; the download SHALL be cancellable.

### Essence modes
- WHILE in Earthbound mode THE SYSTEM SHALL refuse any provider that is paid or not on a local URL, with a
  recoverable `essence_blocked` error and no silent switch.
- WHILE in Astral mode THE SYSTEM SHALL send to a cloud provider only when it was explicitly assigned to the
  agent or task.
- WHEN a fallback provider is paid and the mode is not Netherworld THE SYSTEM SHALL NOT fall back.
- WHEN embeddings are requested from a non-local provider outside Netherworld THE SYSTEM SHALL refuse.

### Calls
- WHEN a call is made THE SYSTEM SHALL redact secrets from every message, check the context window, enforce
  budgets, acquire the per-provider concurrency semaphore, apply requests-per-minute limits, record a
  disclosure and record usage (estimated when the provider returns none).
- WHEN a call fails before the first token with HTTP 429, 5xx or a network error THE SYSTEM SHALL retry with
  exponential backoff (honouring `Retry-After`) up to `retry.maxRetries`; after the first token it SHALL NOT
  retry.
- WHEN a paid call would exceed a global or per-provider daily/monthly USD or token budget THE SYSTEM SHALL
  throw `budget_exhausted` before sending.
