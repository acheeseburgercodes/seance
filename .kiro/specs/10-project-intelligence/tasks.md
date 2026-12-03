# Tasks: Project Intelligence

## Implemented

- [x] File list and viewer with `.env` hidden and Monaco rendering: `tests/e2e/app.spec.ts`.
- [x] Selection explanation routed to the Oracle only: `tests/unit/orchestration.test.ts`.
- [x] Selection explanation cache: `tests/unit/orchestration.test.ts` ("reuses a cached explanation for an
  unchanged selection").
- [x] `find_symbol` and `read_file_range` over MCP, with traversal and `.env` refused:
  `tests/unit/hermes.test.ts`.
- [x] Static dependency data (imports resolved): `tests/unit/indexing.test.ts`.
- [x] Architecture route Wraith → Architect → Oracle → Sentinel: `tests/unit/orchestration.test.ts`.
- [x] Resurrection report after restart ("Continue the conversation"): `tests/e2e/app.spec.ts`.
- [x] Example workspace for demos: `examples/programming-workspace/`.

## Remaining

- [ ] Unit test for `staticArchitecture()` content on the sample project.
- [ ] Unit test for `files.read` limits (10 MB image cap, 2,000,000-char truncation, sensitive path
  refusal through IPC).
- [ ] Unit test for `resurrection()` change detection (modified and deleted files).
- [ ] Unit test for each `ACTION_TASK` mapping reaching the runtime task.
- [ ] Call graph (who calls a function) is not built; `dependencies` covers file-level imports only.
- [ ] Import resolution exists for TS/JS and Python only; other languages store specifiers unresolved.
