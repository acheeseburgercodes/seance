# kv-lite (demo project)

> Demo data for SÉANCE. Not a real product.

A tiny in-memory key-value server.

- `src/server.ts` parses requests and dispatches commands.
- `src/protocol.ts` defines the line protocol (`GET key`, `SET key value`, `DEL key`).
- `src/store.ts` owns the data and expiry.
- `src/cache.ts` is an LRU cache in front of the store.

## Architecture

```
server.ts -> protocol.ts
server.ts -> store.ts -> cache.ts
```
