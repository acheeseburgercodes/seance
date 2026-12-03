# Design: Application Architecture

## Layers

| Layer | Entry | Responsibility |
|---|---|---|
| Main | `src/main/index.ts` | Window, session hardening, CSP, single-instance lock, service bootstrap |
| Services | `src/main/services.ts` | Dependency wiring of every subsystem; `dispose()` on quit |
| IPC | `src/main/ipc/handlers.ts` | One `ipcMain.handle(IPC_INVOKE, ...)` dispatcher, sender check, zod validation |
| Contract | `src/shared/ipc.ts`, `src/shared/schemas.ts`, `src/shared/types.ts` | Channel inputs (zod), outputs and events (types) |
| Preload | `src/preload/index.ts` | `window.seance = { invoke, on, pathForFile }` via `contextBridge` |
| Renderer | `src/renderer/App.tsx`, `src/renderer/pages/*` | React 18 UI, zustand stores, lazy pages |

## Service graph (from `createServices`)

```
SQLite (database/db.ts + migrations.ts)
 ├─ SettingsService (settings.ts)          ├─ Vault (security/vault.ts, Cipher)
 ├─ WorkspaceService (workspaces/)         ├─ DisclosureLog (security/disclosure.ts)
 ├─ ParserRegistry (parsers/registry.ts)   ├─ UsageLedger (intelligence/budgets/ledger.ts)
 ├─ ProviderService ──► SearchService (retrieval/search.ts, query embedder)
 ├─ Grimoire (memory/grimoire.ts) ──► ProjectTools (intelligence/tools/projectTools.ts)
 ├─ NativeRuntime ──► RuntimeService (native | hermes | external)
 ├─ AgentService (agents/agentService.ts, seeds coven.ts)
 ├─ WorkflowStore, Indexer (indexing/indexer.ts, embed callback)
 ├─ HermesToolServer (intelligence/mcp/toolServer.ts)
 ├─ OrchestrationEngine (orchestration/engine.ts)
 ├─ AcademicService, GraphService
 └─ WorkspaceWatcher (one active workspace at a time)
```

## Data flow for a renderer call

1. Renderer `call(channel, input)` (`src/renderer/lib/api.ts`) → `window.seance.invoke`.
2. Preload forwards `(IPC_INVOKE, channel, input)` with `ipcRenderer.invoke`.
3. Main checks `isTrustedSender` (dev server URL or the packaged `file://` renderer directory), channel
   membership, then `ipcInputs[channel].safeParse(input)`.
4. Handler runs; result is wrapped as `IpcResult<T>`.

Events flow the other way through `webContents.send(IPC_EVENT_PREFIX + name)`; preload only subscribes
to the four names in its `EVENTS` list.

## Persistence

SQLite via `better-sqlite3` 11.10.0 (synchronous, transactions). Tables: settings, workspaces, files,
chunks + `chunks_fts` (FTS5 contentless), embeddings, symbols, imports, bookmarks, providers, runtimes,
credentials, agents, workflows, conversations, messages, executions, execution_events, memories +
`memories_fts`, memory_sources, explanation_cache, usage, disclosures, concepts, assessments, questions,
attempts, flashcards. Config objects (providers, runtimes, agents, workflows) are stored as JSON columns.

## Key decisions

- **Single invoke channel + zod table** instead of one `ipcMain.handle` per channel: one place to enforce
  sender trust and validation.
- **Services are Electron-free** so `tests/unit/helpers.ts#makeServices` can build the whole graph in
  Vitest; only `electronCipher()` imports Electron lazily.
- **Tests run inside Electron's Node** (`scripts/run-tests.mjs`, `ELECTRON_RUN_AS_NODE=1`) so the
  `better-sqlite3` native ABI matches the app.
- **One watcher at a time**: opening a workspace stops the previous watcher.
- **Crash recovery** is done in the `OrchestrationEngine` constructor by rewriting non-terminal rows.
