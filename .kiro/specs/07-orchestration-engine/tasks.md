# Tasks: Orchestration Engine

## Implemented

- [x] Deterministic Guided routing per intent: `tests/unit/orchestration.test.ts` ("explains a selection
  with the Oracle only", "routes architecture to Wraith, Architect, Oracle and Sentinel", "routes maths to
  the Alchemist", "routes recall to the Archivist", "routes viva preparation to the Spectre and Oracle").
- [x] Never routes to an unusable agent; selection uses fewer agents than architecture:
  `tests/unit/orchestration.test.ts`.
- [x] Coven Selection with synthesiser fan-in: `tests/unit/orchestration.test.ts` ("coven selection uses
  only the selected agents").
- [x] Explicit action beats text rules: `tests/unit/orchestration.test.ts` ("classifies explicit actions
  before text rules").
- [x] Cycle rejection (property test): `tests/unit/orchestration.test.ts` ("property: plan validation
  rejects every cyclic plan").
- [x] Citation tag parsing: `tests/unit/orchestration.test.ts` ("parses citation tags").
- [x] Ritual validation (cycles, missing agents): `tests/unit/orchestration.test.ts`.
- [x] End-to-end Wraith → Oracle → Sentinel with verified and `missing_file` citations, tool events and
  usage: `tests/unit/orchestration.test.ts`; UI timeline in `tests/e2e/app.spec.ts`.
- [x] Explanation cache reuse at zero tokens: `tests/unit/orchestration.test.ts`.
- [x] Spirit Channel runs exactly one agent: `tests/unit/orchestration.test.ts`.
- [x] Offline answer with deterministic agents only: `tests/unit/orchestration.test.ts`,
  `tests/e2e/app.spec.ts` (Wraith answers without a model).
- [x] Cancellation: `tests/unit/orchestration.test.ts` ("cancels a running execution").

## Remaining

- [ ] Unit test for the model planner path (long/compound request → `planWithModel` → validated plan, and
  invalid planner output → default route with a recoverable `step.failed`).
- [ ] Unit test for Ritual execution via `routeWorkflow`: condition true/false branches, parallel fan-in,
  output node.
- [ ] Unit test for approval steps (approve continues; decline cancels).
- [ ] Unit test for Grand Séance gating (native supervisor outside Netherworld → `essence_blocked`).
- [ ] Unit test for per-request token budget exhaustion and agent `maxCostUsd`.
- [ ] Unit test for `execution.timeout` abort and `stale` citation status.
- [ ] Web retrieval is not implemented: there is no web-search agent or tool, and the
  `privacy.allowWebRetrieval` setting is not read by any code.
- [ ] LangGraph is not integrated (see spec 04 for the suggested route).
