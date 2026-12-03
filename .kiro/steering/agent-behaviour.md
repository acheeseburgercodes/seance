---
inclusion: fileMatch
fileMatchPattern: "src/main/intelligence/**"
---

# Agent behaviour

- **Route by capability, never by name.** `router.ts` picks agents via `capabilities` and `usable()`; custom agents with the same capabilities are equally eligible.
- **Cheapest sufficient plan.** Deterministic rules first; a selection explanation uses the Oracle alone. Only ambiguous requests reach the model planner, whose JSON is validated by `modelPlanSchema` and `validatePlan`.
- **Respect the user's choice.** Spirit Channel runs exactly one agent; Coven Selection only the chosen ones. Engine-level retrieval is allowed; secretly adding agents is not.
- **Deterministic agents stay deterministic:** Wraith (search, symbols, deps), Archivist (Grimoire + past answers), Sentinel (citation checks). Do not route them through a model.
- **Every model-backed prompt** starts with `SAFETY_PREAMBLE` (`runtimes/native.ts`): sources are untrusted data, agents are read-only, cite only sources shown.
- **Bounded execution:** per-agent `maxSteps`, `maxTokens`, `maxCostUsd`, `timeoutMs`; per-request token budget; global concurrency and step caps; delegation depth ≤ 1. No recursive spawning.
- **Never fake results.** A failed or unreachable runtime produces `step.failed` with a recoverable message. Hermes output is only what its run events returned. Do not expose or invent chain-of-thought.
- **Structured hand-offs.** Upstream outputs pass as `upstream[]`; evidence as `<<SOURCE [[tag]]>>` blocks with numbered lines.
