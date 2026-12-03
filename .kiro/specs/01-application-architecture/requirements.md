# Requirements: Application Architecture

SÉANCE is a local-first Electron desktop app (Windows x64 first) with three isolated layers: a privileged
main process, a minimal preload bridge, and a sandboxed React renderer. This spec covers process layout,
service wiring, persistence and the IPC contract.

## User stories

1. As a user, I want SÉANCE to run entirely on my machine, so that my files and history stay local unless I
   choose otherwise.
2. As a user, I want my workspaces, conversations and memory to survive restarts and crashes.
3. As a developer, I want one typed IPC contract, so that renderer and main cannot drift apart.
4. As a developer, I want each subsystem to be a service with explicit dependencies, so that it can be unit
   tested without Electron.

## Acceptance criteria

### Process model
- WHEN the app starts THE SYSTEM SHALL acquire a single-instance lock and quit a second instance after
  focusing the first window.
- WHEN a BrowserWindow is created THE SYSTEM SHALL enable `contextIsolation`, `sandbox` and `webSecurity`,
  and disable `nodeIntegration`, webviews and drag-and-drop navigation.
- WHEN the environment variable `SEANCE_USER_DATA` is set THE SYSTEM SHALL use it as the `userData`
  directory (isolated test and portable data).

### Services
- WHEN the main process is ready THE SYSTEM SHALL construct every service through `createServices()` with a
  data directory, a cipher and an event emitter, and SHALL NOT require Electron inside the services
  themselves (except the cipher factory).
- WHEN the app quits THE SYSTEM SHALL stop the file watcher, stop the MCP tool server and close SQLite.

### Persistence
- WHEN services start THE SYSTEM SHALL open `seance.sqlite` in the data directory and apply migrations.
- WHEN an execution was running, queued or awaiting approval at the previous shutdown THE SYSTEM SHALL mark
  it `partial` and keep its partial outputs.

### IPC contract
- WHEN the renderer calls the main process THE SYSTEM SHALL route the call through a single invoke channel
  with a channel name from `ipcInputs` and SHALL reject unknown channels with `unknown_channel`.
- WHEN an IPC input arrives THE SYSTEM SHALL validate it against its zod schema before any handler runs, and
  SHALL return `invalid_input` with at most three issues on failure.
- WHEN an IPC call comes from a frame other than the app's own renderer THE SYSTEM SHALL return `forbidden`.
- WHEN a handler throws THE SYSTEM SHALL return `{ ok: false, error: { code, message } }` instead of
  propagating an exception to the renderer.
- WHEN the main process pushes events THE SYSTEM SHALL only use the fixed event names `exec.event`,
  `index.progress`, `ollama.pull` and `files.changed`.

### Renderer
- WHEN the user switches pages THE SYSTEM SHALL lazy-load the page module and show a fallback while loading.
- WHEN the user presses Ctrl+K THE SYSTEM SHALL toggle the command palette; Ctrl+. SHALL cancel the latest
  running execution; Ctrl+Shift+M SHALL open the Soul Map for the open workspace.
