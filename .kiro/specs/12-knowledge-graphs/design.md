# Design: Knowledge Graphs

## Components

| Module | Role |
|---|---|
| `src/main/graph/graphService.ts` | `soulMap()`, `ghosts()`, `resurrection()`, exported `findCycles()` |
| `src/shared/types.ts` | `GraphNode`, `GraphEdge` (`imports`, `contains`, `prerequisite`, `related`, `references`, `inferred`; `verified` flag), `GhostFinding` |
| `src/main/ipc/handlers.ts` | `graph.soulMap`, `graph.ghosts` channels |
| `src/renderer/pages/SoulMap.tsx` | React Flow canvas, layer toggles, search, ghost panel, open-in-Crypt on node click |
| `src/renderer/features/soulmap/layout.worker.ts` | Force-directed layout off the UI thread (cluster by group, relax along edges) |

## Node ids

`f:<relPath>`, `d:<dir>`, `s:<symbolId>`, `c:<conceptId>`, `m:<memoryId>`. Edge ids encode kind and
endpoints (`i:a->b`, `c:dir->file`, `cs:<symbolId>`, `p:parent->child`, `pre:a->b`, `r:mem->file`), which
makes de-duplication a set lookup.

## Ghost heuristics

- Entry-point pattern: `index|main|app|cli|server|__init__|__main__|setup|conftest|vite.config|
  electron.vite.config|*.test|*.spec|test_*`.
- Unused symbols: FTS5 `MATCH "<name>"` against chunks of other files.
- Cycles: DFS with a recursion stack, de-duplicated by sorted member set, capped at 50 internally.

## Key decisions

- **Only verified edges are solid.** Import and containment edges come from syntax trees and resolved
  paths; model-generated prerequisites are drawn as unverified.
- **Confidence is part of the data**, not the UI, so agents and exports keep the distinction.
- **Hard caps** (1,500 nodes, 600 symbols, 200 notes) keep React Flow responsive on large repos.
- **No 3D.** The graph is 2D React Flow; Three.js is not used.
