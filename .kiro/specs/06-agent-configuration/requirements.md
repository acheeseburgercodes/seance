# Requirements: Agent Configuration (The Coven and the Summoning Forge)

Agents are data, not code. The default council (The Coven) ships as built-ins; users can edit, disable,
duplicate, create, export and import agents in the Summoning Forge.

## User stories

1. As a user, I want a ready council (Medium, Wraith, Architect, Oracle, Archivist, Sentinel, Alchemist,
   Spectre) that works the moment I connect a model.
2. As a user, I want to give an agent a different model, runtime, tools, budget or instructions.
3. As a user, I want my edits to survive updates, and a way to reset built-ins.
4. As a user, I want to share agent definitions without leaking my provider setup.

## Acceptance criteria

- WHEN services start THE SYSTEM SHALL insert any missing built-in agent and SHALL NOT overwrite an existing
  one.
- WHEN an agent is saved THE SYSTEM SHALL validate it with `agentConfigSchema`, and reject an unknown
  `runtimeId` (`runtime_missing`) or unknown `providerId` (`provider_missing`).
- WHEN a built-in deterministic agent is saved THE SYSTEM SHALL keep `deterministic: true`; a user cannot
  turn Wraith, Archivist or Sentinel into model-backed agents.
- WHEN a user agent is saved THE SYSTEM SHALL force `deterministic: false`.
- WHEN the user deletes a built-in THE SYSTEM SHALL refuse with `forbidden`; built-ins can only be disabled.
- WHEN an agent is duplicated THE SYSTEM SHALL create a non-built-in, non-deterministic copy named
  "<name> (copy)".
- WHEN built-ins are reset THE SYSTEM SHALL restore their default definitions while keeping each one's
  `providerId` and `modelId`.
- WHEN onboarding connects a provider THE SYSTEM SHALL assign it to every native, model-backed agent that
  has no provider.
- WHEN agents are exported THE SYSTEM SHALL write `{ format: "seance.agent/1", agents }` with `providerId`
  cleared.
- WHEN agents are imported THE SYSTEM SHALL validate the file, give colliding ids new ids, fall back to the
  native runtime when the referenced runtime is missing, clear `providerId`, and report per-agent errors.
- WHEN the user tests an agent with a prompt THE SYSTEM SHALL return output, latency, token count and error.
- WHEN routing selects agents THE SYSTEM SHALL use `capabilities`, never agent names.
- WHEN a tool is invoked for an agent THE SYSTEM SHALL refuse tools not in its `allowedTools`
  (`permission_denied`), refuse `search_project_memory` unless `memoryPolicy.read` is true, and refuse
  `save_learning_note` unless `memoryPolicy.write` is true.
