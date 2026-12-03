# Tasks: Agent Configuration

## Implemented

- [x] Default Coven seeded without overwriting edits (`agentService.ts`, `coven.ts`); every engine test in
  `tests/unit/orchestration.test.ts` runs on the seeded council.
- [x] Save validation against known runtimes/providers (`agentService.save`); Hermes agent saved in
  `tests/unit/hermes.test.ts`.
- [x] Provider assignment from onboarding (`assignDefaultProvider`), used in
  `tests/unit/orchestration.test.ts`.
- [x] Tool allowlist enforced at call time: `tests/unit/hermes.test.ts` ("lists only the Hermes agent's
  allowed tools") shows `save_learning_note` withheld.
- [x] Capability-based routing: `tests/unit/orchestration.test.ts` ("never routes to an unusable agent",
  routing cases by capability).
- [x] Built-in delete refusal, duplicate, reset, export/import (implemented in `agentService.ts`; not yet
  unit tested).
- [x] Forge UI with test run (`src/renderer/pages/Forge.tsx`, `agents.test` channel).

## Remaining

- [ ] Unit tests for export (provider ids stripped), import (id collision, missing runtime → native,
  invalid file errors), duplicate, reset (keeps provider/model) and built-in delete refusal.
- [ ] Enforce `delegation.canDelegate`, `delegation.maxDepth`, `delegation.allowedAgents` and the global
  `orchestration.maxDelegationDepth`, or remove them from the Forge to avoid implying a control that does
  not exist.
- [ ] `memoryPolicy.read` is enforced by the `search_project_memory` tool, but the deterministic Archivist
  path in `engine.ts#runDeterministic` calls `grimoire.search` directly without checking it. Apply the
  same check there.
- [ ] Unit test for `agents.test` IPC handler (output, latency, tokens, error).
