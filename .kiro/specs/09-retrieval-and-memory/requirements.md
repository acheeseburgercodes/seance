# Requirements: Retrieval and Memory (the Grimoire)

Retrieval finds the passages an agent needs within a token budget. The Grimoire is SÉANCE's
workspace-scoped long-term memory, grounded in sources and aware of when those sources change.

## User stories

1. As a user, I want questions answered from the right passages of my files, cited by line or page.
2. As a user, I want identifier searches (`getUserName`, `hash_password`) to match their parts.
3. As a user with a local embedding model, I want semantic search without sending my files to the cloud.
4. As a learner, I want saved explanations and notes I can search, pin, edit, export and reset.
5. As a user, I want to know when a saved explanation is out of date.

## Acceptance criteria

### Search
- WHEN a query is searched THE SYSTEM SHALL fuse lexical FTS5 (BM25 over text, title, path), filename
  matches, symbol-name matches and, when available, semantic cosine matches using reciprocal rank fusion,
  and report which signals matched (`via`).
- WHEN user text becomes an FTS query THE SYSTEM SHALL quote every token and drop all FTS operators, split
  camelCase and snake_case identifiers, drop stop words and keep at most 16 tokens.
- WHEN no local embedding provider is configured, embeddings are disabled, or the workspace has no vectors
  for that model THE SYSTEM SHALL skip semantic search silently.
- WHEN semantic similarity is ≤ 0.2 THE SYSTEM SHALL ignore the match.

### Context packing
- WHEN context is built for an agent THE SYSTEM SHALL pack passages in rank order into the token budget,
  skip duplicate chunks and overlapping line ranges, wrap each in `<<SOURCE [[tag]] — title>>` with
  numbered lines, and return the refs actually included.

### Embeddings
- WHEN indexing finishes and a local embedding provider exists THE SYSTEM SHALL embed chunks that have no
  vector for the current model, 32 at a time, up to 200 rounds, stopping on cancel.

### Grimoire
- WHEN a memory is saved THE SYSTEM SHALL store it with type (`working`, `semantic`, `episodic`, `learner`,
  `procedural`), sources with the current file hash, concepts, agent and provenance, and index it in
  `memories_fts`.
- WHEN memories are searched THE SYSTEM SHALL rank by pinned then BM25, or list recent ones for an empty
  query, filtered by type.
- WHEN an external runtime searches memory THE SYSTEM SHALL return only memories marked `shareExternal`.
- WHEN a memory's cited file changes hash or is deleted THE SYSTEM SHALL mark it stale.
- WHEN the user resets a workspace's memory (with `confirm: true`) THE SYSTEM SHALL delete its memories,
  FTS rows, cached explanations, conversations and saved UI state.
- WHEN the user exports knowledge THE SYSTEM SHALL write `seance.workspace-knowledge/1` JSON with
  memories, concepts, flashcards and conversations, and no credentials.

### Conversations
- WHEN memory is enabled for a conversation THE SYSTEM SHALL pass the last six messages (each ≤ 2000 chars)
  as history.
