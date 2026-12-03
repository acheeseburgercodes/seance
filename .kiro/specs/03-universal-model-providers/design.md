# Design: Universal Model Providers

## Components

| Module | Role |
|---|---|
| `src/main/intelligence/providers/types.ts` | `ProviderAdapter` contract (`listModels`, `chat` async generator of `ChatEvent`, optional `embed`), HTTP helpers (`ensureOk`, `sseData`, `ndjson`, `ProviderHttpError`) |
| `src/main/intelligence/providers/openaiCompatible.ts` | OpenAI, Groq, OpenRouter, DeepSeek, Mistral, custom, LM Studio, llama.cpp, LocalAI, vLLM |
| `src/main/intelligence/providers/anthropic.ts` | Anthropic Messages API |
| `src/main/intelligence/providers/gemini.ts` | Google Gemini |
| `src/main/intelligence/providers/ollama.ts` | Ollama chat/embeddings, `ollamaStatus`, `pullModel` (NDJSON progress) |
| `src/main/intelligence/providers/catalog.ts` | `PROVIDER_PRESETS`, `isLocalUrl`, curated Ollama list, `recommendModels` |
| `src/main/intelligence/providers/hardware.ts` | RAM/CPU/GPU detection for recommendations |
| `src/main/intelligence/providers/providerService.ts` | CRUD, health, detection, policy, retries, fallback, embeddings |
| `src/main/intelligence/budgets/ledger.ts` | `UsageLedger`: cost, budgets, summaries |
| `src/renderer/pages/Gateway.tsx`, `src/renderer/features/providers/Onboarding.tsx` | Provider UI and first-run wizard |

## Call pipeline (`ProviderService.streamOnce`)

```
assertAllowed (enabled + Essence mode + explicit)
 → model + key present → redactSecrets(messages) → estimate tokens ≤ contextWindow
 → ledger.assertWithinBudget → semaphore(maxConcurrency).acquire → rateLimit(requestsPerMinute)
 → disclosures.record → adapter.chat(...) with AbortSignal.any([user, timeout])
 → retry loop (only before first event) → classify errors → finally: release + ledger.record
```

`stream()` wraps `streamOnce()` and tries `fallbackProviderId` only for `provider_unavailable`,
`rate_limited` or `quota_exhausted`, only if nothing was emitted, and only to a free provider unless the
mode is Netherworld. `complete()` collects a stream; `embed()` is local-only outside Netherworld.

## Locality

`isLocalUrl` treats `localhost`, `127.0.0.1`, `::1` and private IPv4 ranges (10/8, 172.16/12, 192.168/16)
as local. `ProviderService.isLocal(p)` additionally requires `paid === false`. A LAN inference box is
therefore allowed in Earthbound mode.

## Key decisions

- **One adapter for every OpenAI-compatible server** keeps the matrix small; differences live in presets
  (capabilities, default URL, `needsKey`).
- **No silent provider switching**: policy errors are recoverable `SeanceError`s surfaced on the timeline.
- **Usage is recorded even on failure** with `ok = 0` and an estimate flag, so the ledger never under-reports.
- **Costs are estimates** from user-supplied `pricing`; a paid provider without pricing records `null` cost
  and is flagged estimated.
