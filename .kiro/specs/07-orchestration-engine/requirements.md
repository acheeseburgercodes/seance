# Requirements: Orchestration Engine

The engine turns a user request into a plan of agent steps, runs them as a dependency graph with budgets,
streams every event to the UI, verifies citations and stores the result.

## User stories

1. As a user, I want simple questions answered by the fewest agents, and complex ones by a fitting team.
2. As a user, I want to choose the mode: Guided, Spirit Channel (one agent), Coven Selection (chosen agents),
   Grand Séance (autonomous supervisor) or a saved Ritual.
3. As a user, I want to see every step, tool call, delegation and token count live, and cancel at any time.
4. As a user, I want citations checked against my files before I trust an answer.

## Acceptance criteria

### Planning
- WHILE in Guided mode THE SYSTEM SHALL classify intent with deterministic rules (explicit `action` and
  `selection` first, then text rules for recall, assess, architecture, dependencies, math, research,
  explore) and build a chain plan from usable agents by capability.
- WHEN a guided request is long (> 280 chars) or compound THE SYSTEM SHALL ask a model planner for a JSON
  plan, validate it (schema, roster, no cycles, ≤ `maxSteps`) and fall back to the default
  retrieve → explain → verify route if invalid.
- WHEN a selection is explained THE SYSTEM SHALL use only the teacher, adding the explorer only for the
  `why`, `related` and `io` actions.
- WHILE in Spirit Channel THE SYSTEM SHALL run exactly the one selected agent.
- WHILE in Coven Selection THE SYSTEM SHALL run only the selected agents ordered gather → analyse → teach →
  synthesise → verify, with parallel thinkers feeding a synthesiser.
- WHILE in Grand Séance THE SYSTEM SHALL require a supervisor with `delegate`; a native supervisor SHALL
  require Netherworld mode and gets one bounded planning pass; a Hermes supervisor runs as one step.
- WHILE running a Ritual THE SYSTEM SHALL convert workflow nodes into steps, turning condition nodes into
  guarded steps and parallel nodes into fan-in dependencies.
- WHEN a plan has duplicate ids, unknown dependencies or a cycle THE SYSTEM SHALL reject it.
- THE SYSTEM SHALL never route to a disabled or unusable agent.

### Execution
- WHEN a plan is ready THE SYSTEM SHALL run steps whose dependencies are done, at most
  `orchestration.maxConcurrency` at a time, and mark unreachable steps `skipped`.
- WHEN a step's remaining request budget is below 500 tokens, or an agent's `maxCostUsd` is spent, THE
  SYSTEM SHALL fail that step with `budget_exhausted`.
- WHEN `executionTimeoutMs` elapses or the user cancels THE SYSTEM SHALL abort, mark pending steps
  `cancelled`, and finish as `cancelled` or `partial`.
- WHEN an approval step is reached THE SYSTEM SHALL set status `awaiting_approval`, emit
  `approval.required` and wait; declining SHALL cancel the run.
- WHEN an unchanged selection is explained again with the same agent, model, level and action THE SYSTEM
  SHALL reuse the cached explanation at zero tokens.

### Results
- WHEN the run ends THE SYSTEM SHALL pick the output step, else the single terminal non-verify step, else
  join multiple terminals under headings, parse citation tags, verify them and append the Sentinel report.
- WHEN a citation's file is missing, its range exceeds the file, or the file changed since retrieval THE
  SYSTEM SHALL mark it `missing_file`, `out_of_range` or `stale`.
- THE SYSTEM SHALL persist every event (except streaming deltas), the plan, the answer and the per-step state.
