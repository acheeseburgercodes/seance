# Tasks: Retrieval and Memory

## Implemented

- [x] Hybrid search by keyword, identifier part and filename: `tests/unit/indexing.test.ts` ("finds
  passages by keyword, identifier part and filename").
- [x] Context packing with citation tags: same test asserts `[[src/auth.ts:` in `context().text`.
- [x] FTS sanitisation and identifier splitting: `tests/unit/security.test.ts` ("splits identifiers",
  "property: arbitrary user input never produces an invalid MATCH expression").
- [x] Grimoire save and stale marking on source change: `tests/unit/indexing.test.ts` ("marks dependent
  memories stale when a cited source changes").
- [x] Deleted files leave search results: `tests/unit/indexing.test.ts` ("removes deleted files from the
  index").
- [x] Archivist recall route: `tests/unit/orchestration.test.ts` ("routes recall to the Archivist").
- [x] Conversations and Grimoire survive restart: `tests/e2e/app.spec.ts`.
- [x] Incremental local embeddings and query embedding (`services.ts`); not unit tested (tests disable
  embeddings).

## Remaining

- [ ] Unit test for semantic search with a mock embedding endpoint (vectors stored, `via` includes
  `semantic`, 0.2 threshold).
- [ ] Unit test for `shareExternal` filtering of `search_project_memory` under an external tool context.
- [ ] Unit test for `mem.reset` and `mem.export` (no credentials in output).
- [ ] Unit test for context packing overlap removal and budget truncation.
- [ ] Web retrieval is not implemented (no web search tool or provider); `privacy.allowWebRetrieval` is
  stored but unused.
- [ ] Linear cosine scan will slow down on very large workspaces; consider an ANN index (e.g.
  `sqlite-vec`) if workspaces beyond ~100k chunks are a goal.
