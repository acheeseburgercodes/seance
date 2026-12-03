# Hermes Agent integration

[Hermes Agent](https://github.com/NousResearch/hermes-agent) by Nous Research is an autonomous agent framework (not the Hermes model family). SÉANCE connects to a separately installed Hermes; it does not bundle or install it.

## Interface used

SÉANCE uses only Hermes's documented API server ([docs](https://hermes-agent.nousresearch.com/docs/user-guide/features/api-server)), checked against the documentation published in December 2026:

| Purpose | Endpoint |
| --- | --- |
| Liveness | `GET /health` |
| Compatibility | `GET /v1/capabilities` — must report `object: hermes.api_server.capabilities` and features `run_submission`, `run_events_sse`, `run_stop` |
| Profiles | `GET /v1/models` |
| Run a task | `POST /v1/runs` with `input`, `instructions`, `session_id`, optional `model` (profile); headers `Idempotency-Key`, `X-Hermes-Session-Key` |
| Live events | `GET /v1/runs/{id}/events` (SSE): `message.delta`, `tool.started`, `tool.completed`, `subagent.start`, `subagent.complete`, `run.completed`, `run.failed`, `run.cancelled`, `run.interrupted` |
| Cancel | `POST /v1/runs/{id}/stop` |
| Session info | `GET /api/sessions/{id}` |

No terminal output is scraped. If a stream ends without a terminal event, SÉANCE polls `GET /v1/runs/{id}` and reports the real status.

## Setup

1. Install Hermes (Windows: Hermes Desktop installer, or `iex (irm https://hermes-agent.nousresearch.com/install.ps1)`) and configure its model (`hermes setup`).
2. In `~/.hermes/.env`:
   ```
   API_SERVER_ENABLED=true
   API_SERVER_KEY=<a long random value>
   ```
3. Run `hermes gateway`. It listens on `http://127.0.0.1:8642`.
4. SÉANCE → Gateway → Hermes → **Add Hermes instance**: URL, the API_SERVER_KEY, optional profile. **Save and test** shows the capabilities and profiles. A **Hermes** entity appears in the Coven.
5. Optional, recommended: in the same tab enable **Serve read-only project tools**, copy the snippet into `~/.hermes/config.yaml` under `mcp_servers`, then `/reload mcp` or restart the gateway. Hermes can then call `search_project`, `read_file_range`, `find_symbol`, `get_dependencies` and the other tools allowed on the Hermes entity.

You can add several instances (local and remote, different profiles).

## Using it

- **Spirit Channel**: talk to Hermes directly.
- **Coven Selection / Rituals**: Hermes as one step among native agents.
- **Grand Séance**: Hermes as the supervisor; its own delegations appear as subagent events in the Ritual Chamber.
- **Guided Séance**: requests like "research … comprehensively" route to Hermes when it is enabled and reachable.

## Isolation and permissions

- Each SÉANCE conversation maps to its own Hermes session (`seance-<workspace>-<conversation>`); long-term memory is scoped with `X-Hermes-Session-Key: seance:workspace:<id>`.
- The MCP tool server binds to 127.0.0.1, requires a bearer token, rejects browser origins, and answers only for a workspace while a Hermes step from that workspace is running (30-minute grant). Tools are read-only and limited to the Hermes entity's allowlist. Only memories you mark shareable are visible.
- **Hermes's own built-in tools (terminal, files, browser) are controlled by Hermes, not SÉANCE.** Restrict its toolsets and approvals in Hermes, or use its Docker backend, before using it on sensitive projects. Hermes profiles are not OS-level isolation.

## Compatibility

Hermes's autonomous loop needs tool calling and large context windows (its local-model guide targets at least 64K). Small local models on 4 GB GPUs may loop or stop early. If a run fails or Hermes is unreachable, the step fails with the reason and the conversation stays usable; switch the entity to the native runtime in the Summoning Forge or use native agents. SÉANCE never reports a Hermes result it did not receive.

## Verification status

The adapter is contract-tested against a mock that implements the documented endpoints and events (`tests/unit/hermes.test.ts`: health, auth failure, streamed tools and delegation, usage, cancellation via stop, disconnected runtime) and the MCP server is tested over real HTTP. It has **not yet been exercised against a live Hermes installation** on this machine. To verify: follow the setup above, then ask Hermes in Spirit Channel to "list the files in this project using the SÉANCE tools" and confirm `mcp_seance_*` tool events in the Timeline.
