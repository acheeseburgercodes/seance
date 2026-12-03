---
inclusion: always
---

# Testing

- **Unit/integration:** `npm test` runs Vitest inside Electron's Node (`scripts/run-tests.mjs`). Tests live in `tests/unit/` and build real services with `makeServices()` and a fake cipher.
- **Mocks speak real protocols:** `tests/support/mocks.ts` provides an OpenAI-compatible SSE server; `tests/unit/hermes.test.ts` mocks the documented Hermes API server (capabilities, runs, run events, stop). Test through HTTP, not by stubbing adapters.
- **Property-based tests** (fast-check) for security and orchestration invariants: path guard never escapes, FTS sanitiser never produces invalid MATCH, cyclic plans are always rejected. Add one when you add a new boundary or invariant.
- **End-to-end:** `npm run test:e2e` builds and drives the real Electron app with Playwright (`tests/e2e/app.spec.ts`): onboarding, offline Wraith, provider via the Gateway form, grounded answer with verified citations, privacy ledger, restart persistence, and zero renderer console errors. Use `SEANCE_USER_DATA` for isolation.
- **What must be covered for any change:** the acceptance criterion it implements, its failure path (unreachable provider, budget stop, cancel), and any security rule it touches.
- Rebuild (`npm run build`) before E2E; the E2E suite runs against `out/`.
