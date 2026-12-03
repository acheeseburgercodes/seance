# Design: Retrieval and Memory

## Components

| Module | Role |
|---|---|
| `src/main/retrieval/search.ts` | `SearchService.search` (hybrid RRF), `context` (budgeted packing), `toFtsQuery`, `citeTag`, `numberLines`, vector encode/decode/cosine |
| `src/main/services.ts` | `embedQuery` (query vectors) and `embed` (incremental chunk vectors) closures |
| `src/main/memory/grimoire.ts` | `Grimoire`: save, update, delete, search, stale list, reset, export |
| `src/main/indexing/indexer.ts` | `markDependentsStale` on change/delete |
| `src/main/intelligence/tools/projectTools.ts` | `search_project`, `retrieve_project_context`, `retrieve_academic_material`, `search_project_memory`, `save_learning_note` |
| `src/renderer/pages/Grimoire.tsx`, `pages/Resurrection.tsx` | Memory browser, sessions, stale warnings, resume view |

## Ranking

```
score(chunk) = Σ weight / (60 + rank)
  lexical FTS5  weight 1.0   bm25(text 1.0, title 2.0, rel_path 1.5), limit 3×
  filename LIKE weight 0.8   up to 3 chunks per query word
  symbol name   weight 1.2   chunk containing the symbol's start line
  semantic      weight 1.0   cosine > 0.2, top 2×limit
```

Vectors are `Float32Array` stored as BLOBs in `embeddings (chunk_id, workspace_id, model, dim, vector)`;
similarity is a linear scan per workspace and model.

## Staleness

`memory_sources (memory_id, workspace_id, rel_path, hash)` records each cited file's hash at save time.
On reindex of a changed file, `markDependentsStale` sets `memories.stale = 1` where the stored hash differs
(or the file was deleted) and deletes `explanation_cache` rows for that path. The renderer gets the count
through `files.changed` and shows a toast.

## Key decisions

- **Hybrid without a vector database.** SQLite FTS5 plus a linear cosine scan is enough for one workspace
  on a laptop and keeps the app a single file store.
- **Local-only embeddings by default.** `embeddingProvider()` returns only local providers; cloud
  embedding requires Netherworld (spec 03).
- **Sanitised FTS input** is property-tested so no user string can produce an FTS syntax error.
- **Web retrieval is not implemented.** All retrieval is over the indexed workspace;
  `privacy.allowWebRetrieval` is unused.
