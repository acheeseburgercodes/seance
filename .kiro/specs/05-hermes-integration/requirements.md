# Requirements: Hermes Integration

SÉANCE can connect to a Hermes Agent (Nous Research) API server and run it as an agent, and can expose its
own read-only project tools back to Hermes over a local MCP server.

## User stories

1. As a user running Hermes locally, I want to connect it with a URL and API key and see whether it is
   compatible.
2. As a user, I want Hermes's tool use and subagent delegation to appear on the SÉANCE timeline.
3. As a user, I want Hermes to inspect only the workspace I am asking about, read-only.
4. As a user, I want cancelling in SÉANCE to stop the Hermes run.

## Acceptance criteria

### Connection and health
- WHEN health is checked THE SYSTEM SHALL call `GET /health`, then `GET /v1/capabilities` and require
  `object == "hermes.api_server.capabilities"`; otherwise report `incompatible`.
- WHEN any of `run_submission`, `run_events_sse`, `run_stop` is missing THE SYSTEM SHALL report
  `incompatible` and name the missing features.
- WHEN Hermes answers 401/403 THE SYSTEM SHALL report `auth_failed` mentioning `API_SERVER_KEY`.
- WHEN `/health` is unreachable THE SYSTEM SHALL explain how to enable the API server
  (`API_SERVER_ENABLED=true`, `hermes gateway`).
- WHEN `GET /v1/models` succeeds THE SYSTEM SHALL list the returned ids as profiles.

### Runs
- WHEN a Hermes step executes THE SYSTEM SHALL `POST /v1/runs` with `input` (redacted), `instructions`
  (safety preamble, agent instructions, level, workspace id), a session id derived from workspace and
  conversation, an `Idempotency-Key` and `X-Hermes-Session-Key: seance:workspace:<id>`.
- WHEN run events stream THE SYSTEM SHALL map `message.delta`, `tool.started`, `tool.completed`,
  `subagent.start(ed)`, `subagent.complete(d)`, `run.completed`, `run.failed`, `run.interrupted`,
  `run.cancelled` onto `RuntimeEvent`s and results.
- WHEN `run.completed` carries usage THE SYSTEM SHALL record it with Hermes's reported provider and model.
- WHEN `error_code == "iteration_budget_exhausted"` THE SYSTEM SHALL return `incomplete`.
- WHEN the stream ends without a terminal event THE SYSTEM SHALL poll `GET /v1/runs/{id}` once instead of
  assuming success.
- WHEN the execution is cancelled THE SYSTEM SHALL `POST /v1/runs/{id}/stop` for every active run of it.
- WHEN a Hermes step runs THE SYSTEM SHALL record a disclosure with recipient type `runtime`.

### SÉANCE MCP tool server
- WHEN enabled in settings THE SYSTEM SHALL listen on `127.0.0.1:<port>` (default 47321) at `/mcp` only.
- WHEN a request has an `Origin` header, a non-loopback `Host`, or a wrong bearer token THE SYSTEM SHALL
  reject it (403/403/401); comparison SHALL be constant-time.
- WHEN tools are listed THE SYSTEM SHALL return only the Hermes agent's `allowedTools`, each requiring
  `workspace_id`.
- WHEN a tool is called for a workspace not granted to a running Hermes step (30-minute grant) THE SYSTEM
  SHALL return an error result.
- WHEN a tool call succeeds THE SYSTEM SHALL record a disclosure with recipient type `mcp`.
