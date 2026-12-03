# Design: Hermes Integration

## Components

| Module | Role |
|---|---|
| `src/main/intelligence/runtimes/hermes.ts` | `HermesRuntime` implementing `AgentRuntime` over the documented Hermes API server |
| `src/main/intelligence/mcp/toolServer.ts` | `HermesToolServer`: local MCP (Streamable HTTP, stateless) exposing `ProjectTools` |
| `src/main/intelligence/agents/coven.ts` | `HERMES_AGENT(runtimeId)` template (capabilities incl. `research`, `delegate`) |
| `src/main/ipc/handlers.ts` | `runtimes.*` channels, `runtimes.toolServerInfo`, restart of tool server on settings change |
| `src/renderer/pages/Gateway.tsx` | Runtime form, health display, Hermes config snippet |

## Endpoints used (only documented ones)

`GET /health`, `GET /v1/capabilities`, `GET /v1/models`, `POST /v1/runs`, `GET /v1/runs/{id}/events` (SSE),
`POST /v1/runs/{id}/stop`, `GET /v1/runs/{id}` (fallback poll), `GET /api/sessions/{id}`.
Reference: https://hermes-agent.nousresearch.com/docs/user-guide/features/api-server

## Execution sequence

```
engine.runModelAgent → runtime.health() (fail step if !ok) → onExternalStep(ws) → toolServer.grant(ws, 30 min)
HermesRuntime.execute:
  capabilities() if not cached → sessionId = "seance-<ws>-<conv>" (sanitised, ≤120 chars)
  disclosures.record(runtime) → POST /v1/runs → run_id → active[exec:step] = run_id
  GET events (SSE) → map events → return on terminal event
  finally: remove abort listener, drop active entry
Hermes → (its own MCP client) → POST 127.0.0.1:<port>/mcp with Bearer token → tools/list, tools/call
  → grant check → ProjectTools.run(ctx.external = true) → disclosures.record(mcp)
```

The token is generated once (24 random bytes, base64url) and stored in the vault as
`mcp:hermes-tool-server`. `info()` returns a masked hint plus a ready `~/.hermes/config.yaml` snippet.

## Key decisions

- **Contract-tested, not live-tested.** `tests/unit/hermes.test.ts` runs the adapter against a mock that
  implements the documented API surface. No live Hermes install has been exercised yet.
- **Workspace grants instead of open access.** Hermes can only call tools for a workspace while SÉANCE is
  running a Hermes step for it, plus a grace period.
- **External tool context.** `external: true` limits `search_project_memory` to memories the user marked
  `shareExternal`.
- **Hermes's own built-in tools are out of SÉANCE's control.** Terminal, web or file tools that Hermes
  ships are governed by Hermes's own configuration; SÉANCE only governs the MCP tools it exposes.
- **SÉANCE is an MCP server only.** There is no MCP client for connecting third-party MCP servers.
