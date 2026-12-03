# Requirements: Testing and Distribution

SÉANCE is tested at three levels (unit, contract, end to end) and shipped as a Windows x64 NSIS installer
built in CI.

## User stories

1. As a developer, I want unit tests that run against the real SQLite and parsers without launching a window.
2. As a developer, I want contract tests for external protocols (OpenAI-compatible, Hermes, MCP) using
   local mocks, never paid services.
3. As a developer, I want an end-to-end test that drives the real Electron app through first run, a grounded
   answer and a restart.
4. As a user, I want a normal Windows installer that lets me choose the install folder.

## Acceptance criteria

### Unit and contract tests
- WHEN `npm test` runs THE SYSTEM SHALL execute Vitest inside Electron's Node (`ELECTRON_RUN_AS_NODE=1`)
  so native modules use the Electron ABI, with a single fork and a 20 s test timeout.
- WHEN a test needs a model or runtime THE SYSTEM SHALL use a local mock server (`tests/unit/helpers.ts`,
  `tests/support/mocks.ts`) and never a real provider.
- WHEN a test needs services THE SYSTEM SHALL build them with `makeServices()` in a temporary data
  directory under `node_modules/.cache/seance-test-tmp`.
- THE SYSTEM SHALL include property-based tests (fast-check) for path containment, FTS sanitisation and
  plan cycle rejection.

### End to end
- WHEN `npm run test:e2e` runs THE SYSTEM SHALL build the app and run Playwright against Electron with an
  isolated `SEANCE_USER_DATA`, one worker, serial tests, and traces on failure.
- WHEN the e2e suite finishes THE SYSTEM SHALL fail if any renderer console error occurred, except known
  Electron/DevTools noise.
- WHEN `SEANCE_SCREENSHOTS=1` is set THE SYSTEM SHALL capture documentation screenshots into
  `docs/screenshots/`.

### Type checking
- WHEN `npm run typecheck` runs THE SYSTEM SHALL type-check main/preload/shared (`tsconfig.node.json`) and
  renderer (`tsconfig.web.json`) with `--noEmit`.

### CI
- WHEN code is pushed to `main` or a pull request is opened THE SYSTEM SHALL, on `windows-latest` with
  Node 22: install, fetch the Electron binary and `better-sqlite3` prebuild for Electron, typecheck, unit
  test, build, run Playwright, package with electron-builder and upload the installer.

### Distribution
- WHEN `npm run dist` runs THE SYSTEM SHALL build an x64 NSIS installer (not one-click, per-user, choosable
  directory, desktop shortcut) containing `out/**`, only the mapped tree-sitter grammars, unpacked native
  and WASM modules, and the `examples/` folder as an extra resource.
