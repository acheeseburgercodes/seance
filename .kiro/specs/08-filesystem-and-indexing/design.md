# Design: Filesystem and Indexing

## Components

| Module | Role |
|---|---|
| `src/main/filesystem/scanner.ts` | `scanDirectory`, `buildFilter` (shared with the watcher) |
| `src/main/filesystem/watcher.ts` | `WorkspaceWatcher` on chokidar 4, debounced batches |
| `src/main/indexing/indexer.ts` | `Indexer`: jobs, pause/resume/cancel, `indexFile`, `indexPaths`, stale marking, import resolution |
| `src/main/indexing/resolveImports.ts` | Static resolution of relative TS/JS and Python imports |
| `src/main/parsers/registry.ts` | Extension → parser map; honest "No parser" limitation |
| `src/main/parsers/code.ts` | web-tree-sitter 0.22.6 + `tree-sitter-wasms` grammars (TS, TSX, JS, Python, Java, Kotlin, Go, Rust, C, C++, C#, Ruby, PHP, Swift, Lua, Scala, Bash, Dart, Zig, Elixir, Solidity, Vue); `PLAIN_CODE` windowed formats |
| `src/main/parsers/documents.ts` | Markdown, PDF (pdfjs-dist), DOCX (mammoth), PPTX/XLSX (JSZip), CSV (papaparse), notebooks, images |
| `src/main/parsers/text.ts` | Encoding detection and line windows |
| `src/main/security/sensitive.ts`, `pathGuard.ts` | Exclusion rules and path containment |
| `src/main/workspaces/workspaceService.ts` | Workspaces, file import, saved UI state |

## Indexing flow

```
start(ws) → scanDirectory(root, limits, exclusions) → for each file:
   gate(pause/cancel) → unchanged size+mtime? count & continue
   indexFile: read → sha256 → same hash? touch & return
              parse (registry) → txn { upsert file, clear old data, insert chunks + chunks_fts,
                                       symbols, imports, markDependentsStale }
   setImmediate between files
→ remove files not seen (unless truncated) → resolveAllImports → embed() → done | cancelled
```

The watcher path (`services.ts#watch`) calls `indexPaths`, which re-checks `isSensitivePath` and
`resolveInside` for every path before reading.

## Key decisions

- **WASM tree-sitter** avoids native grammar builds on Windows; only mapped grammars are packaged
  (`electron-builder.yml`).
- **Contentless FTS5** (`chunks_fts`) keeps the index small; rows are deleted by rowid on reindex.
- **Hash-based stale detection** links memories to file hashes through `memory_sources`.
- **No OCR.** Scanned PDFs and images are recorded with a limitation; the `indexing.ocr` setting exists but
  is disabled in the UI.
