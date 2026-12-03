---
inclusion: always
---

# Coding standards

- TypeScript strict with `noUncheckedIndexedAccess`; `npm run typecheck` must pass for both `tsconfig.node.json` and `tsconfig.web.json`.
- Validate at trust boundaries with Zod (IPC, model JSON, external agent events, workflow definitions). Inside the process, rely on types.
- Errors that users can act on are `SeanceError(code, message, recoverable)` with a plain, specific message ("Earthbound mode allows local intelligence only; X is a paid provider").
- Keep modules small and single-purpose; wire dependencies in `services.ts`, not through globals. Main-process services must stay importable without Electron (tests construct them with a fake cipher).
- SQL: prepared statements only; FTS queries only through `toFtsQuery()`.
- Never edit files containing non-ASCII text (e.g. "SÉANCE") with PowerShell `Get-Content`/`Set-Content`; use editor tools.
- No placeholder UI: a control either works or is disabled with an honest explanation.
- Comments explain *why* (constraints, security, protocol facts), not what the code says.
