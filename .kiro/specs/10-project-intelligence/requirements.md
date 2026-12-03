# Requirements: Project Intelligence

Project intelligence covers understanding a codebase: browsing files in the Crypt, explaining selections,
tracing dependencies, architecture analysis, and resuming work later (Resurrection).

## User stories

1. As a developer, I want to open a file, select lines and ask for an explanation at my level.
2. As a developer, I want to know what a file imports and what imports it, from static analysis.
3. As a developer, I want an architecture overview grounded in the real import graph.
4. As a returning user, I want to see what changed since I last opened the workspace and where I left off.

## Acceptance criteria

### Crypt (file browser and viewer)
- WHEN a file is opened THE SYSTEM SHALL refuse sensitive paths, resolve the path inside the workspace,
  mark the file explored and return text, extracted sections, an image data URL (≤ 10 MB) or a limitation.
- WHEN a text file exceeds 2,000,000 characters THE SYSTEM SHALL truncate it and say so.
- WHEN code is shown THE SYSTEM SHALL use a read-only Monaco viewer with syntax colouring.
- WHEN the user bookmarks a line THE SYSTEM SHALL store it per workspace.

### Selection actions
- WHEN the user picks an action on a selection THE SYSTEM SHALL map it to a task: `explain`,
  `line_by_line`, `beginner`, `advanced`, `why`, `dependencies`, `io`, `example`, `related`, `practice`.
- WHEN a selection is explained THE SYSTEM SHALL include the numbered selection as a cited source and name
  the smallest enclosing symbol.

### Dependencies and architecture
- WHEN dependencies are requested THE SYSTEM SHALL list static imports (resolved or external), files that
  import this file, and its symbols.
- WHEN the Architect runs THE SYSTEM SHALL prepend a static analysis block: top-level areas with file counts
  and languages, most-imported files, likely entry points and external dependencies, labelled as verified.
- WHEN the Architect writes a diagram THE SYSTEM SHALL render ```mermaid blocks.

### Tools for agents
- THE SYSTEM SHALL expose read-only tools: `list_project_files`, `search_project`, `read_file_range`
  (≤ 300 lines), `find_symbol`, `get_dependencies`, `retrieve_project_context`, `verify_source_reference`;
  no tool SHALL write to the project or run commands.

### Resurrection
- WHEN a workspace is reopened THE SYSTEM SHALL compare stored mtimes with disk (up to 20,000 files,
  reporting at most 200 changes as modified or deleted), list stale memories, the last conversation and
  message, the last studied concept and open file, and give recommendations.
