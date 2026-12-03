# Requirements: Filesystem and Indexing

SÉANCE indexes a workspace folder (or imported files) into SQLite: file records, text chunks with line or
page locators, syntax-tree symbols and static imports. Indexing is incremental, pausable and never touches
sensitive files.

## User stories

1. As a user, I want to point SÉANCE at a project folder and see progress while it reads it.
2. As a user, I want secrets, dependencies and build output skipped automatically.
3. As a student, I want PDFs, Word, PowerPoint, Excel, CSV, notebooks and Markdown understood with page or
   slide locations.
4. As a user, I want edits on disk to be picked up without a full rescan.

## Acceptance criteria

### Scanning
- WHEN a workspace is scanned THE SYSTEM SHALL skip default dependency/generated directories, sensitive
  names (env files, keys, credentials, tfstate), binary extensions and `.min.js`, user exclusion rules, and
  every ancestor `.gitignore`.
- WHEN a symlink or junction points outside the root THE SYSTEM SHALL skip it; linked directories SHALL NOT
  be followed.
- WHEN a file exceeds `indexing.maxFileSizeKb` THE SYSTEM SHALL skip it with a reason.
- WHEN `indexing.maxFiles` is reached THE SYSTEM SHALL stop, mark the scan truncated and say how to raise the
  limit; files missing from a truncated scan SHALL NOT be deleted.

### Indexing
- WHEN a file's size and mtime are unchanged THE SYSTEM SHALL skip it unless a full reindex is requested;
  WHEN its content hash is unchanged THE SYSTEM SHALL only update size and mtime.
- WHEN a file is indexed THE SYSTEM SHALL replace its chunks, FTS rows, symbols and imports in one
  transaction.
- WHEN a code file has a mapped tree-sitter grammar THE SYSTEM SHALL extract symbols (name, kind, start and
  end line, parent, exported) and import specifiers.
- WHEN indexing finishes THE SYSTEM SHALL resolve imports to workspace files, then compute embeddings if a
  local embedding provider is configured.
- WHEN a format has no parser, or a PDF has no text layer, or a file is an image THE SYSTEM SHALL record an
  honest limitation (OCR is not enabled).
- WHEN a notebook is parsed THE SYSTEM SHALL never execute it; macro-capable Office files SHALL be read as
  text only.
- WHEN indexing runs THE SYSTEM SHALL emit throttled `index.progress` events (≥ 120 ms apart unless forced)
  and yield to the event loop between files; pause, resume and cancel SHALL take effect between files.

### Change detection
- WHEN the open workspace changes on disk THE SYSTEM SHALL batch changes (1.2 s debounce, 400 ms write
  stability) and reindex only those paths.
- WHEN a cited file changes or is deleted THE SYSTEM SHALL mark dependent memories stale, drop cached
  explanations for it and report the count in `files.changed`.

### Import
- WHEN a non-concept workspace is created without a folder THE SYSTEM SHALL create a managed library
  folder under `<userData>/workspaces/<id>/library`.
- WHEN files are imported THE SYSTEM SHALL accept them only into managed (document) workspaces, copy them
  without modifying the source, rename on name collision, and reject non-files, sensitive names, binary
  extensions and files over 200 MB with reasons.
- WHEN a workspace is deleted THE SYSTEM SHALL remove only SÉANCE's records, never the user's folder.
