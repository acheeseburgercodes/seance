# Design: Orchestration Engine

## Components

| Module | Role |
|---|---|
| `src/main/intelligence/orchestration/engine.ts` | `OrchestrationEngine`: `ask`, `cancel`, `approve`, DAG executor, deterministic agents, model agents, final answer |
| `src/main/intelligence/orchestration/router.ts` | `classify`, `routeGuided`, `routeCoven`, `routeDirect`, `routeWorkflow`, `validatePlan` |
| `src/main/intelligence/orchestration/planner.ts` | `planWithModel` (JSON plan from a small model), `extractJson` |
| `src/main/intelligence/orchestration/citations.ts` | `parseCitations`, `verifyCitations` |
| `src/main/intelligence/orchestration/workflows.ts` | `WorkflowStore`, `validateWorkflow` (Ritual Builder) |
| `src/renderer/stores/executions.ts` | Applies `exec.event`s into per-execution views |
| `src/renderer/pages/RitualChamber.tsx`, `features/ask/AskPanel.tsx`, `features/ritual/*` | Ask UI, timeline, Constellation, Ritual Builder |

## Lifecycle

```
ask(input) → ensureConversation → insert execution + user message → setTimeout(executionTimeoutMs) → run()
run(): execution.started → plan() → validatePlan → truncate to maxSteps → plan.ready → step.queued*
       → executeDag() → finalAnswer() → status → assistant message → execution.completed
runStep(): condition guard → all-upstream-skipped guard → approval | output | agent
           agent.deterministic ? runDeterministic : runModelAgent
```

Deterministic agents by capability: `verify` (Sentinel: verify upstream citations), `memory` (Archivist:
Grimoire search plus past assistant messages), otherwise explorer (Wraith: `get_dependencies` for
selections, `find_symbol` for identifier-like words, `search.context` within 40% of the remaining budget).

`runModelAgent` builds context from upstream evidence, else the selection (with enclosing symbol), else
engine-level retrieval if the agent has a search/retrieve tool; prepends static architecture for the
Architect; checks the explanation cache; health-checks non-native runtimes and grants the MCP workspace;
then calls `runtime.execute` with `AbortSignal.any([cancel, agent timeout])`.

## Events

`execution.started`, `plan.ready`, `step.queued|started|delta|completed|failed`, `tool.started|completed`,
`evidence`, `subagent.started|completed`, `usage`, `approval.required`, `execution.completed|failed`.
All but `step.delta` are stored in `execution_events`; all are pushed on `exec.event`.

## Key decisions

- **Deterministic first.** Most intents are routed without a model call; the planner model is used only for
  ambiguous requests, so routing costs nothing in the common case.
- **Verification is mechanical.** The Sentinel confirms that a cited location exists and is current; the
  answer says explicitly that this does not prove the claim.
- **Native delegation depth is 1.** Planned native agents cannot spawn more agents; deeper delegation only
  happens inside Hermes and is reported through `subagent.*` events.
- **LangGraph is not used.** The DAG executor is a small in-house loop over `PlanStep.dependsOn`.
