# Tasks: Agent Runtime Abstraction

## Implemented

- [x] `AgentRuntime` contract and event vocabulary (`runtimes/types.ts`).
- [x] Runtime registry with undeletable native runtime and vault-stored keys (`runtimeService.ts`).
- [x] Native tool loop with allowlist, step and token limits (`native.ts`); exercised by
  `tests/unit/orchestration.test.ts` (Oracle steps on a mock local model).
- [x] Hermes adapter behind the same contract: `tests/unit/hermes.test.ts` (health, auth failure, run
  events, cancel, disconnected runtime fails honestly).
- [x] Engine health check before non-native steps and runtime cancel on execution cancel (`engine.ts`);
  covered by `tests/unit/hermes.test.ts` ("cancels through POST /v1/runs/{id}/stop", "fails honestly when
  Hermes is disconnected").
- [x] External `seance-agent/1` adapter with zod-validated events (`external.ts`) and protocol doc
  `docs/external-agent-protocol.md`.

## Remaining

- [ ] Unit test for `ExternalRuntime`: incompatible health, malformed events ignored, stream without
  `done`, cancel.
- [ ] Unit test for the native tool loop with a tool-calling mock (tool call → tool result → final text),
  including a disallowed tool returning `permission_denied`.
- [ ] LangGraph is not integrated. If wanted, add a `langgraph` runtime type implementing `AgentRuntime`
  (likely via the external protocol or LangGraph Platform API) rather than a new code path in the engine.
- [ ] `getSession` is implemented for Hermes only; native and external return `null`.
