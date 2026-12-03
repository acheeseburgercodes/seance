# Cloud providers

Supported: OpenAI, Anthropic, Google Gemini, Groq, OpenRouter, DeepSeek, Mistral, and any OpenAI-compatible endpoint.

**Consumer subscriptions are not API access.** ChatGPT Plus, Claude Pro and Gemini Advanced do not include API keys. Create a key in each provider's developer console; usage is billed separately by the provider.

## Adding one

Gateway → Model providers → **Add provider…** → choose the type. Fill in the key (stored encrypted, never shown again), the model (use **Discover** after saving), and optionally:

- **Price per 1M tokens** to get cost estimates. Without it, SÉANCE counts tokens but shows cost as unknown.
- **Provider budget** (daily/monthly USD, daily tokens). The global budget is in Settings → Budgets.
- **Requests per minute**, **max concurrent requests**, **retries** for rate limits.
- **Fallback provider**: used when this one is down or rate-limited. A paid fallback is automatic only in Netherworld mode.

Click **Test**: it lists models and reports latency, authentication failures, wrong URLs or a missing model.

## Essence modes

| Mode | Cloud calls |
| --- | --- |
| Earthbound (default) | None. Cloud-assigned agents fail with a clear message. |
| Astral | Only providers explicitly assigned to the agent doing the work. No automatic cloud fallback. Cloud embeddings of your workspace are not allowed. |
| Netherworld | All configured providers, paid fallbacks and autonomous Grand Séances. |

## Assigning per agent

Summoning Forge → choose an entity → Provider and Model. Each entity can use a different provider. The routing planner uses Settings → Orchestration's routing provider or the Medium's.

## What is sent

Only the passages retrieved for the request (never whole repositories), after secret redaction. Every send is listed in Settings → Privacy with the files involved.
