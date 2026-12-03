# Requirements: Knowledge Graphs (Soul Map and Ghost Files)

The Soul Map visualises a workspace as a graph of files, directories, symbols, concepts and notes. Ghost
Files lists things that look forgotten or broken, labelled by how certain the finding is.

## User stories

1. As a developer, I want to see how files import each other and which are central.
2. As a learner, I want concepts, prerequisites and my saved notes on the same map as the material.
3. As a developer, I want to find dead code, cycles and broken imports, without false certainty.

## Acceptance criteria

### Soul Map
- WHEN the Soul Map is requested THE SYSTEM SHALL include only the requested layers (`files`, `symbols`,
  `concepts`, `notes`, `directories`; default files, concepts, notes).
- WHEN files are included THE SYSTEM SHALL add one node per non-skipped file with language, kind, status and
  explored flag, and `imports` edges only for statically resolved imports between nodes present.
- WHEN directories are included THE SYSTEM SHALL add directory nodes and `contains` edges.
- WHEN symbols are included THE SYSTEM SHALL add up to 600 exported top-level symbols with `contains` edges
  from their file.
- WHEN concepts are included THE SYSTEM SHALL add parent `contains` edges (verified only for user-made
  concepts) and `prerequisite` edges marked unverified.
- WHEN notes are included THE SYSTEM SHALL add up to 200 semantic/procedural memories with `references`
  edges to cited files, and a stale flag.
- WHEN the graph exceeds 1,500 nodes THE SYSTEM SHALL stop adding nodes and return `truncated: true`.
- THE SYSTEM SHALL drop edges whose endpoints are not in the node set and de-duplicate edges by id.
- WHEN the map is drawn THE SYSTEM SHALL compute a force-directed layout in a Web Worker and draw unverified
  edges dashed; a "verified only" toggle SHALL hide unverified edges.

### Ghost Files
- WHEN ghosts are requested THE SYSTEM SHALL report, each with `confirmed` or `heuristic` confidence:
  - unreferenced TS/JS/Python files that are not entry-point-like or under tests/scripts/examples/docs
    (heuristic);
  - exported symbols whose name appears in no other indexed file (heuristic, up to ~300 findings);
  - directories with ≥ 3 files none of which were opened (confirmed);
  - a missing top-level README (confirmed);
  - circular dependencies from resolved imports (confirmed, up to 20);
  - unresolved relative TS/JS imports (heuristic, up to 50);
  - stale saved explanations (confirmed).
- WHEN findings are shown THE SYSTEM SHALL explain that heuristic findings need the user's judgement.
