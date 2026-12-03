# Design: Agent Runtime Abstraction

## Components

| Module | Role |
|---|---|
| `src/main/intelligence/runtimes/types.ts` | `AgentRuntime`, `RuntimeTask`, `RuntimeEvent`, `RuntimeResult`, `LEVEL_GUIDE` |
| `src/main/intelligence/runtimes/native.ts` | `NativeRuntime` tool loop, `SAFETY_PREAMBLE` |
| `src/main/intelligence/runtimes/hermes.ts` | `HermesRuntime` (see spec 05) |
| `src/main/intelligence/runtimes/external.ts` | `ExternalRuntime` for `seance-agent/1` (`docs/external-agent-protocol.md`) |
| `src/main/intelligence/runtimes/runtimeService.ts` | Registry, `NATIVE_RUNTIME`, instance cache, `test()` |
| `src/main/intelligence/tools/projectTools.ts` | Tools available to native and (via MCP) Hermes agents |

## RuntimeTask

The engine builds a `RuntimeTask` per step: agent config, workspace/conversation/execution/step ids, the
step task and original request, pre-retrieved `context` (already budgeted, with `<<SOURCE [[tag]]>>` blocks),
`contextFiles` for the privacy ledger, upstream model outputs, last six history messages, explanation level,
a `ToolContext` (`external: true` for non-native) and the remaining token budget.

## Native loop

```
messages = [system(preamble + persona + instructions + level), ...history, user(evidence + findings + request + task)]
for step < agent.budget.maxSteps:
   stream provider (tools only if provider.capabilities.toolCalling)
   emit delta / usage (cost from pricing)
   no tool calls → completed
   run each tool via ProjectTools.run (allowlist enforced) → append tool messages, emit evidence
return incomplete (step limit)
```

## External protocol

`GET /health` → `{ protocol, name, version?, capabilities }`; `POST /execute` (SSE) with
`{ executionId, sessionId, instructions, task, request, level, context, upstream }`; events
`delta | tool | done | error` validated with zod; `POST /cancel`. Context is redacted before sending and a
disclosure is recorded. An OpenAI-compatible model server is a provider, not a runtime.

## Key decisions

- **Uniform event vocabulary** lets the timeline, usage accounting and evidence panel ignore which runtime
  ran a step (`OrchestrationEngine.onRuntimeEvent`).
- **Instances are cached per runtime id** and dropped on save/delete so config changes take effect.
- **Deterministic agents bypass runtimes entirely** (spec 07); a runtime is only used for model-backed steps.
- **Native delegation is structural**: native agents cannot spawn agents; only the planner composes them.
