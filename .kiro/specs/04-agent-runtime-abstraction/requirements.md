# Requirements: Agent Runtime Abstraction

An agent's *runtime* decides how its step executes: SÉANCE's own tool loop on a model provider (native),
a connected Hermes Agent, or a user-registered external agent speaking `seance-agent/1`. The orchestrator
must treat them uniformly.

## User stories

1. As a developer, I want one interface every agent framework implements, so that adding a framework touches
   one adapter and the registry.
2. As a user, I want to switch any agent between runtimes in the Summoning Forge.
3. As a user, I want honest errors when a runtime is down, not a silent substitute.

## Acceptance criteria

### Contract
- THE SYSTEM SHALL define `AgentRuntime` with `connect`, `disconnect`, `health`, `capabilities`,
  `createSession`, `execute(task, emit, signal)`, `cancel(executionId)`, `getSession` and `dispose`.
- WHEN a runtime executes THE SYSTEM SHALL emit only the `RuntimeEvent` variants `delta`, `tool.started`,
  `tool.completed`, `subagent.started`, `subagent.completed`, `usage`, `evidence`, `notice`, and SHALL
  return a `RuntimeResult` with status `completed`, `incomplete`, `failed` or `cancelled`.

### Registry
- THE SYSTEM SHALL always list a built-in `native` runtime that cannot be deleted.
- WHEN a runtime config is saved THE SYSTEM SHALL store its key in the vault under `runtime:<id>` and dispose
  any cached instance.
- WHEN a disabled runtime is requested THE SYSTEM SHALL throw `runtime_disabled`.

### Native runtime
- WHEN a native agent has no provider THE SYSTEM SHALL fail with `no_provider` and a pointer to the Forge.
- WHEN the provider supports tool calling THE SYSTEM SHALL offer only the agent's `allowedTools` and loop up
  to `budget.maxSteps`, returning `incomplete` at the step or token limit.
- WHEN building prompts THE SYSTEM SHALL prepend the safety preamble that marks retrieved content as
  untrusted data and requires citation tags.

### External runtime (`seance-agent/1`)
- WHEN `/health` does not return `protocol: "seance-agent/1"` THE SYSTEM SHALL report `incompatible`.
- WHEN streamed events fail schema validation THE SYSTEM SHALL ignore them.
- WHEN a stream ends without `done` THE SYSTEM SHALL return `incomplete` if output exists, else `failed`.

### Engine integration
- WHEN a non-native agent step starts THE SYSTEM SHALL check runtime health first and fail the step with
  `runtime_unavailable` if unhealthy.
- WHEN an execution is cancelled THE SYSTEM SHALL call `cancel(executionId)` on every non-native runtime in
  the plan.
