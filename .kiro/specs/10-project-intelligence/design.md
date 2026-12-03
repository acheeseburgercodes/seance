# Design: Project Intelligence

## Components

| Module | Role |
|---|---|
| `src/renderer/pages/Crypt.tsx` | File tree, viewer, selection toolbar, ask panel, bookmarks |
| `src/renderer/components/CodeView.tsx` | Read-only Monaco, selection highlight (`.seance-highlight`) |
| `src/renderer/features/ask/AskPanel.tsx` | Mode/agent picker, level, streaming answer, timeline |
| `src/main/ipc/handlers.ts` | `files.list`, `files.read` (`readFileContent`), `files.symbols`, `files.dependencies`, `files.bookmark*` |
| `src/main/intelligence/tools/projectTools.ts` | Read-only agent tools with path guard, sensitive-path refusal and output cap (12,000 chars) |
| `src/main/intelligence/orchestration/engine.ts` | `ACTION_TASK` map, selection context, `staticArchitecture()` |
| `src/main/graph/graphService.ts` | `resurrection()` report |
| `src/renderer/pages/Resurrection.tsx` | Resume view |

## Selection flow

```
Crypt selection + action → exec.ask { selection: {relPath, startLine, endLine, text}, action }
  → classify → 'selection' (or 'dependencies' / 'assess')
  → routeGuided: Oracle only (+ Wraith for why/related/io)
  → runModelAgent: context = <<SOURCE [[path:a-b]] — user selection inside <kind> <name>>> + numbered text
  → explanation cache key = sha256(ws, path, file hash, range, action, level, agent, provider, model, request)
```

## Static architecture block

SQL over `files` and `imports`: top 20 top-level directories by indexed file count with languages; 12
most-imported resolved files; up to 8 entry-point-like names (`main.`, `index.`, `app.`, `server.`,
`__main__`); 15 most common unresolved non-relative specifiers.

## Key decisions

- **Read-only by construction**: there is no write or exec tool, so no permission prompt is needed for
  project tools.
- **Static facts are labelled** as verified; the model is told to separate them from inference.
- **Selection cache** makes repeat explanations free and is invalidated when the file hash changes.
- **Resurrection uses stored mtimes** rather than a rescan, so opening a large workspace stays fast.
