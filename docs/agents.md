# Creating agents and rituals

## The Summoning Forge

Open it from the Coven (**Summon a new entity**, **Configure**, **Duplicate**) or the command palette.

| Setting | Effect |
| --- | --- |
| Name, title, description, sigil, accent | Identity in the UI. They do not affect routing. |
| Runtime | Native (SÉANCE's loop on a model provider), a Hermes instance, or an external `seance-agent/1` endpoint. |
| Provider, model | Native only. Any configured provider; each entity can differ. |
| Capabilities | What routing may use it for: `explain`, `teach`, `math`, `assess`, `architecture`, `research`, `supervise`, `synthesize`, `delegate`, … |
| Instructions | Added after a fixed safety preamble. Instructions are guidance, not security. |
| Tools | Allowlist enforced in code. All tools are read-only except `save_learning_note` (Grimoire only). |
| Memory | Read Grimoire; write Grimoire; receive memories marked shareable (external runtimes). |
| Budgets | Max steps, tokens per run, cost per run, timeout. |
| Delegation | Whether it may supervise a Grand Séance (planning depth is capped at 1). |

Use **Test** to send one prompt (no workspace content) and see latency and tokens before enabling it. Export/import uses `seance.agent/1` JSON and never includes credentials or provider ids.

Built-in deterministic entities (Wraith, Archivist, Sentinel) keep their mechanism; you can change their tools and permissions. Built-ins can be disabled but not deleted; Settings → Orchestration restores them.

## Rituals

Ritual Chamber → **Ritual Builder**. Nodes:

| Node | Runs |
| --- | --- |
| Retrieval | The Wraith's deterministic search (query or the user's request) |
| Agent | A chosen entity with a task |
| Parallel group | Fan-out: everything connected after it runs concurrently |
| Condition | Tests a regex on the upstream output; connect its green (true) and red (false) handles |
| Memory | The Archivist |
| Verification | The Sentinel checks citations in upstream output |
| User approval | Pauses until you approve or decline in the conversation |
| Output | Marks the final answer |

**Validate** checks cycles, missing or disabled agents, agents unusable in the current Essence mode, unlabelled branches and unconnected nodes. Run a saved ritual from the conversation panel in **Ritual** mode.
