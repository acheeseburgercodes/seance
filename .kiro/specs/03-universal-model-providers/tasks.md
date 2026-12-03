# Tasks: Universal Model Providers

## Implemented

- [x] Provider CRUD with vault-stored keys (`providerService.ts`, `security/vault.ts`).
- [x] OpenAI-compatible adapter end to end against a mock local server: `tests/unit/orchestration.test.ts`
  ("answers a project question with verified citations, real tool events and usage") and
  `tests/e2e/app.spec.ts` (Gateway form shows "Connected in N ms").
- [x] Usage ledger records every call: `tests/unit/orchestration.test.ts` (usage rows > 0, 100+20 tokens on
  the e2e timeline).
- [x] Earthbound refuses a paid provider without switching: `tests/unit/orchestration.test.ts` ("Earthbound
  blocks a paid provider and reports a recoverable error instead of switching silently").
- [x] Daily USD budget enforced before a paid call: `tests/unit/orchestration.test.ts` ("enforces the daily
  budget before a paid call").
- [x] Secret redaction before sending: `tests/unit/security.test.ts` ("redacts secrets before text leaves
  the machine").
- [x] Onboarding: Ollama status, hardware-based recommendations, confirmed download with progress
  (`Onboarding.tsx`, `ollama.ts`); `tests/e2e/app.spec.ts` asserts the wizard and the "Continue without a
  model" path.
- [x] Retries before first token, fallback rules, rate limiting, context-window check (implemented in
  `providerService.ts`; not yet unit tested, see below).

## Remaining

- [ ] Unit tests for the Anthropic and Gemini adapters against mocks of their streaming formats.
- [ ] Unit test for retry-before-first-token and no-retry-after-first-token.
- [ ] Unit test for fallback: free fallback allowed, paid fallback blocked outside Netherworld.
- [ ] Unit test for Astral mode `explicit` requirement and for cloud-embedding refusal.
- [ ] `tokensPerMinute` is configurable but not enforced; only `requestsPerMinute` is.
- [ ] Unit tests for `recommendModels` fit classification and `detectLocal` with all ports closed.
- [ ] Ollama `pullModel` cancellation test.
- [ ] Document that private LAN addresses count as local in Earthbound mode, or add a stricter option.
