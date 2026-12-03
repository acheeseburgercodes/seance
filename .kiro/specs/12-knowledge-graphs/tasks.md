# Tasks: Knowledge Graphs

## Implemented

- [x] Soul Map file layer with verified import edges: `tests/unit/indexing.test.ts` ("builds a soul map
  and ghost findings from verified relationships").
- [x] Unreferenced-file ghost labelled heuristic: same test (`src/orphan.ts`).
- [x] Directory, symbol, concept and note layers; node cap and truncation flag (`graphService.ts`).
- [x] Worker layout and React Flow rendering (`SoulMap.tsx`, `layout.worker.ts`); screenshot captured by
  `tests/e2e/screenshots.spec.ts` (`docs/screenshots/soul-map.png`).

## Remaining

- [ ] Unit test for `findCycles` (simple cycle, self-free, de-duplication) and the circular-dependency
  ghost.
- [ ] Unit tests for unused-symbol, broken-reference, missing-README, unexplored-module and
  stale-explanation findings.
- [ ] Unit test for the 1,500-node cap and edge filtering.
- [ ] `related` and `inferred` edge kinds are defined in `GraphEdge` but never produced; either generate
  them (e.g. from shared concepts or embeddings, marked unverified) or remove them.
- [ ] Ctrl+Shift+M opens the Soul Map; add an e2e check.
