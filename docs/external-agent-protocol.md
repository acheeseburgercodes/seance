# External agent protocol: `seance-agent/1`

SÉANCE can use any agent framework that implements this small HTTP protocol. Register it in **Gateway → External agents**. A plain OpenAI-compatible *model* server is not an agent and must be added as a model provider instead.

All requests may carry `Authorization: Bearer <token>` if you set a token. Every response is treated as untrusted and validated with a schema; malformed events are dropped.

## `GET /health`

```json
{ "protocol": "seance-agent/1", "name": "My agent", "version": "1.2.0", "capabilities": { "tools": true, "delegation": false } }
```

## `POST /execute`

Request body:

```json
{
  "executionId": "exec_…", "sessionId": "<workspaceId>:<conversationId>",
  "instructions": "agent instructions from the Summoning Forge",
  "task": "what this step should do", "request": "the user's question", "level": "intermediate",
  "context": "<<SOURCE [[src/a.ts:1-20]]>> … evidence SÉANCE retrieved …",
  "upstream": [{ "agent": "The Wraith", "output": "…" }]
}
```

Respond with `text/event-stream`. Each `data:` line is one JSON event:

| Event | Shape |
| --- | --- |
| text delta | `{"type":"delta","text":"…"}` |
| tool activity | `{"type":"tool","name":"search","status":"started" \| "completed" \| "failed","preview":"…"}` |
| final | `{"type":"done","output":"full answer with [[path:line-line]] citations"}` |
| failure | `{"type":"error","message":"…"}` |

A stream that ends without `done` is reported as incomplete or failed, never as success.

## `POST /cancel`

`{"executionId":"exec_…"}`. Best effort; SÉANCE also aborts the HTTP request.

## What SÉANCE sends

Only the context shown above, after secret redaction. Every call is recorded in **Settings → Privacy**. Memories are included only if the user marked them shareable.
