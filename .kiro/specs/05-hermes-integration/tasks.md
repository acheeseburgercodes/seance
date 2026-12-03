# Tasks: Hermes Integration

## Implemented (contract-tested against a mock of the documented API)

- [x] Health, compatibility and profile listing: `tests/unit/hermes.test.ts` ("reports health,
  compatibility and profiles").
- [x] Clear auth failure: `tests/unit/hermes.test.ts` ("reports authentication failures clearly").
- [x] Run submission with session isolation headers, streamed tool, subagent and usage events, verified
  citations: `tests/unit/hermes.test.ts` ("executes a real run and streams tool and delegation events into
  the timeline").
- [x] Cancel via `POST /v1/runs/{id}/stop`: `tests/unit/hermes.test.ts`.
- [x] Disconnected Hermes fails the execution honestly: `tests/unit/hermes.test.ts`.
- [x] MCP tool server rejects bad tokens: `tests/unit/hermes.test.ts` ("rejects unauthenticated requests").
- [x] MCP tool list limited to the Hermes agent's allowlist: `tests/unit/hermes.test.ts`.
- [x] Ungranted workspaces refused, granted ones served: `tests/unit/hermes.test.ts`.
- [x] Path traversal and `.env` reads refused over MCP: `tests/unit/hermes.test.ts` ("cannot read files
  outside the workspace").

## Remaining

- [ ] Run the adapter against a live Hermes install (`hermes gateway` with `API_SERVER_ENABLED=true`) and
  record the result. `tests/unit/hermes.test.ts` refers to a manual test in `docs/hermes.md`; that file
  does not exist yet. Write it with the exact steps and expected timeline.
- [ ] Re-verify the event names and payload fields (`delta`, `child_session_id`, `duration`, `usage`)
  against the live server; the mapping currently accepts several aliases.
- [ ] Test `Origin` and non-loopback `Host` rejection on the MCP server.
- [ ] Test the fallback poll path (stream ends without a terminal event).
- [ ] Document in the UI that Hermes's own built-in tools (terminal, web, file) follow Hermes's config,
  not SÉANCE's permissions.
- [ ] MCP client for third-party MCP servers is not implemented; only SÉANCE's own server exists.
