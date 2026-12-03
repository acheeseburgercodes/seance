// Ordered, append-only schema migrations. Never edit a shipped migration; add a new one.
export const migrations: string[] = [
  /* 1: core */ `
  CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);

  CREATE TABLE workspaces (
    id TEXT PRIMARY KEY, name TEXT NOT NULL, type TEXT NOT NULL, icon TEXT NOT NULL DEFAULT 'sigil',
    description TEXT NOT NULL DEFAULT '', root_path TEXT, topic TEXT, managed_root INTEGER NOT NULL DEFAULT 0,
    exclusions TEXT NOT NULL DEFAULT '[]', state TEXT, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL,
    last_opened_at INTEGER
  );

  CREATE TABLE files (
    id INTEGER PRIMARY KEY AUTOINCREMENT, workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    rel_path TEXT NOT NULL, ext TEXT NOT NULL, kind TEXT NOT NULL, language TEXT, size INTEGER NOT NULL,
    mtime INTEGER NOT NULL, hash TEXT, status TEXT NOT NULL, limitation TEXT, indexed_at INTEGER,
    explored INTEGER NOT NULL DEFAULT 0, UNIQUE (workspace_id, rel_path)
  );
  CREATE INDEX files_ws ON files(workspace_id);

  CREATE TABLE chunks (
    id INTEGER PRIMARY KEY AUTOINCREMENT, workspace_id TEXT NOT NULL, file_id INTEGER NOT NULL REFERENCES files(id) ON DELETE CASCADE,
    ordinal INTEGER NOT NULL, kind TEXT NOT NULL, title TEXT, start_line INTEGER, end_line INTEGER, page INTEGER,
    locator TEXT, text TEXT NOT NULL, hash TEXT NOT NULL
  );
  CREATE INDEX chunks_file ON chunks(file_id);
  CREATE INDEX chunks_ws ON chunks(workspace_id);
  CREATE VIRTUAL TABLE chunks_fts USING fts5(text, title, rel_path, content='', contentless_delete=1, tokenize='porter unicode61');

  CREATE TABLE embeddings (
    chunk_id INTEGER PRIMARY KEY REFERENCES chunks(id) ON DELETE CASCADE, workspace_id TEXT NOT NULL,
    model TEXT NOT NULL, dim INTEGER NOT NULL, vector BLOB NOT NULL
  );
  CREATE INDEX embeddings_ws ON embeddings(workspace_id, model);

  CREATE TABLE symbols (
    id INTEGER PRIMARY KEY AUTOINCREMENT, workspace_id TEXT NOT NULL, file_id INTEGER NOT NULL REFERENCES files(id) ON DELETE CASCADE,
    name TEXT NOT NULL, kind TEXT NOT NULL, start_line INTEGER NOT NULL, end_line INTEGER NOT NULL, parent TEXT,
    exported INTEGER NOT NULL DEFAULT 0
  );
  CREATE INDEX symbols_ws_name ON symbols(workspace_id, name);
  CREATE INDEX symbols_file ON symbols(file_id);

  CREATE TABLE imports (
    id INTEGER PRIMARY KEY AUTOINCREMENT, workspace_id TEXT NOT NULL, file_id INTEGER NOT NULL REFERENCES files(id) ON DELETE CASCADE,
    specifier TEXT NOT NULL, names TEXT NOT NULL DEFAULT '[]', resolved_rel_path TEXT
  );
  CREATE INDEX imports_ws ON imports(workspace_id);
  CREATE INDEX imports_resolved ON imports(workspace_id, resolved_rel_path);

  CREATE TABLE bookmarks (
    id INTEGER PRIMARY KEY AUTOINCREMENT, workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    rel_path TEXT NOT NULL, line INTEGER, label TEXT NOT NULL, created_at INTEGER NOT NULL
  );

  CREATE TABLE providers (id TEXT PRIMARY KEY, config TEXT NOT NULL, created_at INTEGER NOT NULL);
  CREATE TABLE runtimes (id TEXT PRIMARY KEY, config TEXT NOT NULL, created_at INTEGER NOT NULL);
  CREATE TABLE credentials (owner_id TEXT PRIMARY KEY, ciphertext BLOB NOT NULL, scheme TEXT NOT NULL, updated_at INTEGER NOT NULL);
  CREATE TABLE agents (id TEXT PRIMARY KEY, config TEXT NOT NULL, builtin INTEGER NOT NULL, updated_at INTEGER NOT NULL);
  CREATE TABLE workflows (id TEXT PRIMARY KEY, definition TEXT NOT NULL, updated_at INTEGER NOT NULL);

  CREATE TABLE conversations (
    id TEXT PRIMARY KEY, workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE, title TEXT NOT NULL,
    mode TEXT NOT NULL, agent_ids TEXT NOT NULL, memory_enabled INTEGER NOT NULL, runtime_sessions TEXT NOT NULL DEFAULT '{}',
    created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
  );
  CREATE TABLE messages (
    id TEXT PRIMARY KEY, conversation_id TEXT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE, role TEXT NOT NULL,
    agent_id TEXT, content TEXT NOT NULL, citations TEXT NOT NULL DEFAULT '[]', execution_id TEXT, created_at INTEGER NOT NULL
  );
  CREATE INDEX messages_conv ON messages(conversation_id, created_at);

  CREATE TABLE executions (
    id TEXT PRIMARY KEY, workspace_id TEXT NOT NULL, conversation_id TEXT, request TEXT NOT NULL, mode TEXT NOT NULL,
    plan TEXT, status TEXT NOT NULL, answer TEXT, state TEXT, started_at INTEGER NOT NULL, ended_at INTEGER, error TEXT
  );
  CREATE INDEX executions_ws ON executions(workspace_id, started_at);
  CREATE TABLE execution_events (
    id INTEGER PRIMARY KEY AUTOINCREMENT, execution_id TEXT NOT NULL REFERENCES executions(id) ON DELETE CASCADE,
    type TEXT NOT NULL, payload TEXT NOT NULL, ts INTEGER NOT NULL
  );
  CREATE INDEX exec_events ON execution_events(execution_id, id);

  CREATE TABLE memories (
    id TEXT PRIMARY KEY, workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE, type TEXT NOT NULL,
    title TEXT NOT NULL, content TEXT NOT NULL, sources TEXT NOT NULL DEFAULT '[]', concepts TEXT NOT NULL DEFAULT '[]',
    agent_id TEXT, provenance TEXT, verification TEXT NOT NULL DEFAULT 'unverified', stale INTEGER NOT NULL DEFAULT 0,
    pinned INTEGER NOT NULL DEFAULT 0, share_external INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
  );
  CREATE INDEX memories_ws ON memories(workspace_id, type);
  CREATE VIRTUAL TABLE memories_fts USING fts5(title, content, memory_id UNINDEXED, workspace_id UNINDEXED, tokenize='porter unicode61');
  CREATE TABLE memory_sources (memory_id TEXT NOT NULL REFERENCES memories(id) ON DELETE CASCADE, workspace_id TEXT NOT NULL, rel_path TEXT NOT NULL, hash TEXT);
  CREATE INDEX memory_sources_path ON memory_sources(workspace_id, rel_path);

  CREATE TABLE explanation_cache (
    key TEXT PRIMARY KEY, workspace_id TEXT NOT NULL, rel_path TEXT NOT NULL, file_hash TEXT NOT NULL, content TEXT NOT NULL,
    citations TEXT NOT NULL, created_at INTEGER NOT NULL
  );
  CREATE INDEX explanation_cache_path ON explanation_cache(workspace_id, rel_path);

  CREATE TABLE usage (
    id INTEGER PRIMARY KEY AUTOINCREMENT, ts INTEGER NOT NULL, provider_id TEXT NOT NULL, model TEXT NOT NULL,
    agent_id TEXT, workspace_id TEXT, execution_id TEXT, input_tokens INTEGER NOT NULL, output_tokens INTEGER NOT NULL,
    cost_usd REAL, estimated INTEGER NOT NULL, latency_ms INTEGER, ok INTEGER NOT NULL, error TEXT, paid INTEGER NOT NULL DEFAULT 0
  );
  CREATE INDEX usage_ts ON usage(ts);

  CREATE TABLE disclosures (
    id INTEGER PRIMARY KEY AUTOINCREMENT, ts INTEGER NOT NULL, workspace_id TEXT, recipient_type TEXT NOT NULL,
    recipient_id TEXT NOT NULL, recipient_name TEXT NOT NULL, local INTEGER NOT NULL, summary TEXT NOT NULL,
    files TEXT NOT NULL, bytes INTEGER NOT NULL
  );
  CREATE INDEX disclosures_ts ON disclosures(ts);

  CREATE TABLE concepts (
    id TEXT PRIMARY KEY, workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE, name TEXT NOT NULL,
    summary TEXT NOT NULL DEFAULT '', parent_id TEXT, depth INTEGER NOT NULL DEFAULT 0, ordinal INTEGER NOT NULL DEFAULT 0,
    prerequisites TEXT NOT NULL DEFAULT '[]', origin TEXT NOT NULL, viewed INTEGER NOT NULL DEFAULT 0,
    last_studied_at INTEGER, created_at INTEGER NOT NULL
  );
  CREATE INDEX concepts_ws ON concepts(workspace_id);

  CREATE TABLE assessments (
    id TEXT PRIMARY KEY, workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE, title TEXT NOT NULL,
    concept_ids TEXT NOT NULL, created_at INTEGER NOT NULL
  );
  CREATE TABLE questions (
    id TEXT PRIMARY KEY, assessment_id TEXT NOT NULL REFERENCES assessments(id) ON DELETE CASCADE, concept_id TEXT,
    type TEXT NOT NULL, prompt TEXT NOT NULL, options TEXT NOT NULL DEFAULT '[]', answer TEXT NOT NULL,
    explanation TEXT NOT NULL DEFAULT '', hint TEXT, difficulty INTEGER NOT NULL, sources TEXT NOT NULL DEFAULT '[]', ordinal INTEGER NOT NULL
  );
  CREATE TABLE attempts (
    id INTEGER PRIMARY KEY AUTOINCREMENT, question_id TEXT NOT NULL REFERENCES questions(id) ON DELETE CASCADE,
    answer TEXT NOT NULL, correct INTEGER NOT NULL, score REAL NOT NULL, feedback TEXT NOT NULL, graded_by TEXT NOT NULL, ts INTEGER NOT NULL
  );
  CREATE TABLE flashcards (
    id TEXT PRIMARY KEY, workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE, concept_id TEXT,
    front TEXT NOT NULL, back TEXT NOT NULL, due_at INTEGER NOT NULL, interval_days REAL NOT NULL DEFAULT 0, ease REAL NOT NULL DEFAULT 2.5,
    created_at INTEGER NOT NULL
  );
  `,
];
