# Tasks: Application Architecture

## Implemented

- [x] Main process with hardened `BrowserWindow` (`contextIsolation`, `sandbox`, no `nodeIntegration`) in
  `src/main/index.ts`. Covered end to end by `tests/e2e/app.spec.ts` (app launches, renderer works through
  the bridge).
- [x] Single-instance lock and `SEANCE_USER_DATA` override (`src/main/index.ts`). `tests/e2e/app.spec.ts`
  asserts the app uses the isolated data dir.
- [x] Service container `createServices()` (`src/main/services.ts`); built without Electron in every unit
  test via `tests/unit/helpers.ts`.
- [x] SQLite schema and migrations (`src/main/database/migrations.ts`). Exercised by all unit tests.
- [x] Typed IPC contract with zod validation per channel (`src/shared/ipc.ts`, `src/main/ipc/handlers.ts`).
  Used by `tests/e2e/app.spec.ts` through `window.seance.invoke`.
- [x] Preload bridge exposing only `invoke`, `on` (fixed event list) and `pathForFile`
  (`src/preload/index.ts`).
- [x] Restart restores workspaces, conversations and Grimoire: `tests/e2e/app.spec.ts` ("restart restores
  the workspace, conversations and Grimoire") and `tests/unit/orchestration.test.ts` ("persists
  conversations so a restart can resume them").
- [x] Interrupted executions marked `partial` on startup (`OrchestrationEngine` constructor).
- [x] Lazy-loaded pages and keyboard shortcuts in `src/renderer/App.tsx`.

## Remaining

- [ ] Add a unit test for the IPC dispatcher: unknown channel, invalid input and untrusted sender each
  return the documented error code.
- [ ] Add a unit test for crash recovery (seed a `running` execution row, construct the engine, expect
  `partial`).
- [ ] Upgrade Electron from the pinned 33.2.1 (end of life) to a supported release before any public
  release; re-check `better-sqlite3` prebuilds for the new ABI (`.github/workflows/ci.yml` hardcodes
  `--target 33.2.1`).
- [ ] `package.json` script `postinstall-check` points at `scripts/postinstall-check.mjs`, which does not
  exist. Add the script or remove the entry.
- [ ] Settings `shortcuts` are stored but `App.tsx` hardcodes the key bindings; either honour the stored
  values or drop the setting.
