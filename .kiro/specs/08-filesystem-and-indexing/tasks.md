# Tasks: Filesystem and Indexing

## Implemented

- [x] Sensitive and dependency exclusion: `tests/unit/indexing.test.ts` ("indexes supported files and
  excludes sensitive and dependency files"); `.env` never shown in `tests/e2e/app.spec.ts`.
- [x] Tree-sitter symbols with line numbers (TS and Python): `tests/unit/indexing.test.ts` ("extracts
  symbols with line numbers from the syntax tree").
- [x] Static import resolution (TS relative, Python relative, external unresolved):
  `tests/unit/indexing.test.ts` ("resolves relative imports statically").
- [x] Incremental reindex skips unchanged files; changed citation sources mark memories stale:
  `tests/unit/indexing.test.ts` ("marks dependent memories stale when a cited source changes, and skips
  unchanged files").
- [x] Deleted files removed from the index and search: `tests/unit/indexing.test.ts`.
- [x] Document parsers: DOCX, PPTX (slide numbers), XLSX (shared strings, formula note), PDF (page
  numbers), unsupported formats, notebooks not executed: `tests/unit/indexing.test.ts` ("document
  parsers").
- [x] Progress events, pause/resume/cancel, file-limit truncation (`indexer.ts`).
- [x] File watcher with debounced batches (`watcher.ts`).

## Remaining

- [ ] OCR (Tesseract) for scanned PDFs and images is not implemented. Add it as an opt-in parser stage
  (e.g. `tesseract.js` in a worker), wire `settings.indexing.ocr`, and enable the disabled toggle in
  `src/renderer/pages/Settings.tsx`.
- [ ] Unit tests for pause/resume/cancel and for `maxFiles` truncation not deleting unseen files.
- [ ] Unit test for symlink/junction handling in the scanner (outside target skipped, linked directory
  not followed).
- [ ] Unit test for nested `.gitignore` and user exclusion rules.
- [ ] Unit test for `WorkspaceWatcher` batching (currently `indexPaths` is tested directly).
- [ ] Unit test for `workspaces.importFiles` rejection reasons.
- [ ] Symbol and import tests for grammars beyond TypeScript and Python.
