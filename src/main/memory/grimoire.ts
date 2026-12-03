import { writeFileSync } from 'node:fs';
import type { MemoryRecord, MemoryType, SourceRef } from '@shared/types';
import type { DB } from '../database/db';
import { json } from '../database/db';
import { toFtsQuery } from '../retrieval/search';
import { SeanceError, newId, now } from '../util';

interface Row {
  id: string; workspace_id: string; type: MemoryType; title: string; content: string; sources: string; concepts: string;
  agent_id: string | null; provenance: string | null; verification: MemoryRecord['verification']; stale: number; pinned: number;
  share_external: number; created_at: number; updated_at: number;
}

const toRecord = (r: Row): MemoryRecord => ({
  id: r.id, workspaceId: r.workspace_id, type: r.type, title: r.title, content: r.content, sources: json<SourceRef[]>(r.sources, []),
  concepts: json<string[]>(r.concepts, []), agentId: r.agent_id, provenance: json(r.provenance, null), verification: r.verification,
  stale: !!r.stale, pinned: !!r.pinned, shareExternal: !!r.share_external, createdAt: r.created_at, updatedAt: r.updated_at,
});

export interface SaveMemoryInput {
  workspaceId: string; type: MemoryType; title: string; content: string; sources: SourceRef[]; concepts: string[];
  agentId: string | null; provenance?: MemoryRecord['provenance']; verification?: MemoryRecord['verification'];
}

/**
 * The Grimoire: SÉANCE's canonical, workspace-scoped memory. Source-grounded memories record the hash of
 * every cited file so they can be marked stale when the source changes.
 */
export class Grimoire {
  constructor(private readonly db: DB, private readonly fileHash: (workspaceId: string, relPath: string) => string | null) {}

  get(id: string): MemoryRecord {
    const r = this.db.prepare('SELECT * FROM memories WHERE id = ?').get(id) as Row | undefined;
    if (!r) throw new SeanceError('not_found', 'Memory not found');
    return toRecord(r);
  }

  save(input: SaveMemoryInput): MemoryRecord {
    const id = newId('mem');
    const t = now();
    const sources = input.sources.map((s) => ({ ...s, hash: s.hash ?? this.fileHash(input.workspaceId, s.relPath) ?? undefined }));
    this.db.transaction(() => {
      this.db
        .prepare(`INSERT INTO memories (id, workspace_id, type, title, content, sources, concepts, agent_id, provenance, verification, created_at, updated_at)
                  VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`)
        .run(id, input.workspaceId, input.type, input.title, input.content, JSON.stringify(sources), JSON.stringify(input.concepts),
          input.agentId, input.provenance ? JSON.stringify(input.provenance) : null, input.verification ?? 'unverified', t, t);
      this.db.prepare('INSERT INTO memories_fts (title, content, memory_id, workspace_id) VALUES (?,?,?,?)').run(input.title, input.content, id, input.workspaceId);
      const ins = this.db.prepare('INSERT INTO memory_sources (memory_id, workspace_id, rel_path, hash) VALUES (?,?,?,?)');
      for (const s of sources) ins.run(id, input.workspaceId, s.relPath, s.hash ?? null);
    })();
    return this.get(id);
  }

  update(id: string, patch: { title?: string; content?: string; pinned?: boolean; shareExternal?: boolean }): MemoryRecord {
    const m = this.get(id);
    const title = patch.title ?? m.title;
    const content = patch.content ?? m.content;
    this.db.transaction(() => {
      this.db
        .prepare('UPDATE memories SET title = ?, content = ?, pinned = ?, share_external = ?, updated_at = ? WHERE id = ?')
        .run(title, content, (patch.pinned ?? m.pinned) ? 1 : 0, (patch.shareExternal ?? m.shareExternal) ? 1 : 0, now(), id);
      if (patch.title !== undefined || patch.content !== undefined) {
        this.db.prepare('DELETE FROM memories_fts WHERE memory_id = ?').run(id);
        this.db.prepare('INSERT INTO memories_fts (title, content, memory_id, workspace_id) VALUES (?,?,?,?)').run(title, content, id, m.workspaceId);
      }
    })();
    return this.get(id);
  }

  delete(id: string): void {
    this.db.transaction(() => {
      this.db.prepare('DELETE FROM memories_fts WHERE memory_id = ?').run(id);
      this.db.prepare('DELETE FROM memories WHERE id = ?').run(id);
    })();
  }

  /** Keyword search over memories, ranked by BM25 then pinned/recency. Empty query lists recent memories. */
  search(workspaceId: string, query: string, type: MemoryType | null, limit: number, opts: { externalOnly?: boolean } = {}): MemoryRecord[] {
    const fts = query.trim() ? toFtsQuery(query) : null;
    const typeClause = type ? 'AND m.type = ?' : '';
    const extClause = opts.externalOnly ? 'AND m.share_external = 1' : '';
    const params: unknown[] = [];
    let sql: string;
    if (fts) {
      sql = `SELECT m.* FROM memories_fts f JOIN memories m ON m.id = f.memory_id
             WHERE memories_fts MATCH ? AND f.workspace_id = ? ${typeClause} ${extClause}
             ORDER BY m.pinned DESC, bm25(memories_fts) LIMIT ?`;
      params.push(fts, workspaceId);
    } else {
      sql = `SELECT m.* FROM memories m WHERE m.workspace_id = ? ${typeClause} ${extClause} ORDER BY m.pinned DESC, m.updated_at DESC LIMIT ?`;
      params.push(workspaceId);
    }
    if (type) params.push(type);
    params.push(limit);
    return (this.db.prepare(sql).all(...params) as Row[]).map(toRecord);
  }

  markVerification(id: string, verification: MemoryRecord['verification']): void {
    this.db.prepare('UPDATE memories SET verification = ?, updated_at = ? WHERE id = ?').run(verification, now(), id);
  }

  staleFor(workspaceId: string): Array<{ id: string; title: string }> {
    return this.db.prepare('SELECT id, title FROM memories WHERE workspace_id = ? AND stale = 1 ORDER BY updated_at DESC LIMIT 50').all(workspaceId) as Array<{ id: string; title: string }>;
  }

  reset(workspaceId: string): void {
    this.db.transaction(() => {
      this.db.prepare('DELETE FROM memories_fts WHERE workspace_id = ?').run(workspaceId);
      this.db.prepare('DELETE FROM memories WHERE workspace_id = ?').run(workspaceId);
      this.db.prepare('DELETE FROM explanation_cache WHERE workspace_id = ?').run(workspaceId);
    })();
  }

  /** Portable export of workspace knowledge. Contains no credentials or provider secrets. */
  exportTo(workspaceId: string, file: string, extra: Record<string, unknown>): void {
    const memories = (this.db.prepare('SELECT * FROM memories WHERE workspace_id = ? ORDER BY created_at').all(workspaceId) as Row[]).map(toRecord);
    writeFileSync(file, JSON.stringify({ format: 'seance.workspace-knowledge/1', exportedAt: new Date().toISOString(), memories, ...extra }, null, 2), 'utf8');
  }
}
