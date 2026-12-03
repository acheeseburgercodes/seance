# Notes for coding agents working on SÉANCE

Read `.kiro/steering/` first; it is the source of truth for architecture, security and testing rules.

- Main process: `src/main` (Electron-free services wired in `services.ts`, Electron only in `index.ts` and `ipc/handlers.ts`).
- Renderer: `src/renderer` (React, Zustand). It can only call `window.seance.invoke(channel, input)`.
- Add an IPC channel: schema in `src/shared/ipc.ts` (`ipcInputs` + `IpcOutputs`), handler in `src/main/ipc/handlers.ts`.
- Add a model provider type: adapter implementing `ProviderAdapter` in `src/main/intelligence/providers/`, register it in `providerService.ts` `ADAPTERS` and `catalog.ts` `PROVIDER_PRESETS`, mirror defaults in `src/renderer/features/providers/presets.ts`.
- Add an agent runtime: implement `AgentRuntime` (`runtimes/types.ts`) and construct it in `runtimeService.ts`.
- Add a file format: implement `Parser` and add it to `DEFAULT_PARSERS` in `parsers/registry.ts`.
- Verify: `npm run typecheck && npm test`, then `npm run test:e2e` for UI changes.
- Do not edit files containing "SÉANCE" with PowerShell Set-Content; it corrupts UTF-8.
