import { readFile, stat } from 'node:fs/promises';
import type { FileRecord, IndexProgress } from '@shared/types';
import type { DB } from '../database/db';
import { scanDirectory, type ScannedFile } from '../filesystem/scanner';
import type { ParserRegistry } from '../parsers/registry';
import type { ParsedFile } from '../parsers/types';
import { resolveInside } from '../security/pathGuard';
import { isSensitivePath } from '../security/sensitive';
import { now, sha256 } from '../util';
import { resolveImport } from './resolveImports';

export interface IndexerDeps {
  db: DB;
  parsers: ParserRegistry;
  getRoot: (workspaceId: string) => string | null;
  getExclusions: (workspaceId: string) => string[];
  getLimits: () => { maxFiles: number; maxFileSizeKb: number };
  onProgress: (p: IndexProgress) => void;
  /** Called after files change so dependent explanations/memories can be invalidated and embeddings refreshed. */
  onFilesChanged?: (workspaceId: string, relPaths: string[], staleMemories: number) => void;
  embed?: (workspaceId: string, signal: { stopped: () => boolean }) => Promise<void>;
}

interface Job { progress: IndexProgress; paused: boolean; cancelled: boolean; resume: (() => void) | null }

const idle = (workspaceId: string): IndexProgress => ({
  workspaceId, state: 'idle', stage: 'Idle', discovered: 0, processed: 0, indexed: 0, unsupported: 0, skipped: 0, errors: 0,
  currentFile: null, startedAt: null, finishedAt: null,
});

export class Indexer {
  private jobs = new Map<string, Job>();
  private last = new Map<string, IndexProgress>();
  private lastEmit = 0;

  constructor(private readonly d: IndexerDeps) {}

  status(workspaceId: string): IndexProgress {
    return this.jobs.get(workspaceId)?.progress ?? this.last.get(workspaceId) ?? idle(workspaceId);
  }

  pause(workspaceId: string): IndexProgress {
    const j = this.jobs.get(workspaceId);
    if (j) { j.paused = true; j.progress.state = 'paused'; this.emit(j.progress, true); }
    return this.status(workspaceId);
  }

  resume(workspaceId: string): IndexProgress {
    const j = this.jobs.get(workspaceId);
    if (j?.paused) { j.paused = false; j.progress.state = 'indexing'; j.resume?.(); j.resume = null; this.emit(j.progress, true); }
    return this.status(workspaceId);
  }

  cancel(workspaceId: string): IndexProgress {
    const j = this.jobs.get(workspaceId);
    if (j) { j.cancelled = true; j.paused = false; j.resume?.(); }
    return this.status(workspaceId);
  }

  /** Full scan of the workspace. Unchanged files (same size+mtime, or same hash) are skipped. */
  start(workspaceId: string, full = false): IndexProgress {
    const existing = this.jobs.get(workspaceId);
    if (existing) return existing.progress;
    const root = this.d.getRoot(workspaceId);
    const job: Job = { progress: { ...idle(workspaceId), state: 'scanning', stage: 'Scanning folders', startedAt: now() }, paused: false, cancelled: false, resume: null };
    if (!root) {
      job.progress = { ...job.progress, state: 'done', stage: 'Nothing to index', finishedAt: now(), message: 'This workspace has no files.' };
      this.last.set(workspaceId, job.progress);
      return job.progress;
    }
    this.jobs.set(workspaceId, job);
    void this.run(workspaceId, root, job, full).catch((e: Error) => {
      job.progress = { ...job.progress, state: 'error', stage: 'Failed', message: e.message, finishedAt: now() };
      this.finish(workspaceId, job);
    });
    return job.progress;
  }

  private async gate(job: Job): Promise<boolean> {
    if (job.paused) await new Promise<void>((r) => { job.resume = r; });
    return !job.cancelled;
  }

  private async run(workspaceId: string, root: string, job: Job, full: boolean): Promise<void> {
    const limits = this.d.getLimits();
    const scan = await scanDirectory(root, {
      exclusions: this.d.getExclusions(workspaceId), maxFiles: limits.maxFiles, maxFileSizeBytes: limits.maxFileSizeKb * 1024,
      shouldStop: () => job.cancelled,
      onDiscover: (n) => { job.progress.discovered = n; this.emit(job.progress); },
    });
    job.progress.discovered = scan.files.length;
    job.progress.skipped = scan.skipped.length;
    job.progress.state = 'indexing';
    job.progress.stage = 'Awakening files';
    this.emit(job.progress, true);

    const known = new Map((this.d.db.prepare('SELECT rel_path, size, mtime, status FROM files WHERE workspace_id = ?').all(workspaceId) as Array<{ rel_path: string; size: number; mtime: number; status: string }>).map((r) => [r.rel_path, r]));
    const seen = new Set<string>();
    const changed: string[] = [];
    let stale = 0;

    for (const f of scan.files) {
      if (!(await this.gate(job))) break;
      seen.add(f.relPath);
      const prev = known.get(f.relPath);
      job.progress.processed++;
      job.progress.currentFile = f.relPath;
      if (!full && prev && prev.size === f.size && prev.mtime === f.mtime && prev.status !== 'error') {
        this.countStatus(job, prev.status);
        this.emit(job.progress);
        continue;
      }
      const res = await this.indexFile(workspaceId, f);
      this.countStatus(job, res.status);
      if (res.changed) { changed.push(f.relPath); stale += res.stale; }
      this.emit(job.progress);
      await new Promise((r) => setImmediate(r)); // keep the main process responsive
    }

    if (!job.cancelled) {
      // Files that disappeared since the last scan.
      for (const relPath of known.keys()) {
        if (!seen.has(relPath) && !scan.truncated) { stale += this.removeFile(workspaceId, relPath); changed.push(relPath); }
      }
      job.progress.stage = 'Tracing dependencies';
      this.emit(job.progress, true);
      this.resolveAllImports(workspaceId);
      if (this.d.embed) {
        job.progress.stage = 'Embedding passages';
        this.emit(job.progress, true);
        try { await this.d.embed(workspaceId, { stopped: () => job.cancelled }); } catch (e) { job.progress.message = `Embeddings skipped: ${(e as Error).message}`; }
      }
    }
    job.progress.state = job.cancelled ? 'cancelled' : 'done';
    job.progress.stage = job.cancelled ? 'Cancelled' : 'Awake';
    job.progress.currentFile = null;
    job.progress.finishedAt = now();
    if (scan.truncated) job.progress.message = `Stopped at the ${limits.maxFiles}-file limit. Raise it in Settings → Indexing.`;
    if (changed.length) this.d.onFilesChanged?.(workspaceId, changed, stale);
    this.finish(workspaceId, job);
  }

  private countStatus(job: Job, status: string) {
    if (status === 'indexed') job.progress.indexed++;
    else if (status === 'unsupported') job.progress.unsupported++;
    else if (status === 'error') job.progress.errors++;
    else if (status === 'skipped') job.progress.skipped++;
  }

  private finish(workspaceId: string, job: Job) {
    this.jobs.delete(workspaceId);
    this.last.set(workspaceId, job.progress);
    this.emit(job.progress, true);
  }

  private emit(p: IndexProgress, force = false) {
    const t = Date.now();
    if (!force && t - this.lastEmit < 120) return;
    this.lastEmit = t;
    this.d.onProgress({ ...p });
  }

  /** Incremental path used by the file watcher. */
  async indexPaths(workspaceId: string, relPaths: string[]): Promise<{ changed: string[]; stale: number }> {
    const root = this.d.getRoot(workspaceId);
    if (!root) return { changed: [], stale: 0 };
    const changed: string[] = [];
    let stale = 0;
    for (const relPath of relPaths) {
      if (isSensitivePath(relPath)) continue;
      let abs: string;
      try { abs = resolveInside(root, relPath); } catch { continue; }
      const st = await stat(abs).catch(() => null);
      if (!st || !st.isFile()) {
        const removed = this.removeFile(workspaceId, relPath);
        stale += removed;
        changed.push(relPath);
        continue;
      }
      const res = await this.indexFile(workspaceId, { relPath, absPath: abs, size: st.size, mtime: Math.floor(st.mtimeMs) });
      if (res.changed) { changed.push(relPath); stale += res.stale; }
    }
    if (changed.length) {
      this.resolveAllImports(workspaceId);
      if (this.d.embed) await this.d.embed(workspaceId, { stopped: () => false }).catch(() => undefined);
    }
    return { changed, stale };
  }

  async indexFile(workspaceId: string, f: ScannedFile): Promise<{ status: FileRecord['status']; changed: boolean; stale: number }> {
    const db = this.d.db;
    const ext = this.d.parsers.extOf(f.relPath);
    let buffer: Buffer;
    try { buffer = await readFile(f.absPath); } catch (e) {
      this.upsertFile(workspaceId, f, ext, { kind: 'other', language: null, status: 'error', limitation: `Unreadable: ${(e as Error).message}`, hash: null });
      return { status: 'error', changed: false, stale: 0 };
    }
    const hash = sha256(buffer);
    const prev = db.prepare('SELECT id, hash, status FROM files WHERE workspace_id = ? AND rel_path = ?').get(workspaceId, f.relPath) as { id: number; hash: string | null; status: string } | undefined;
    if (prev && prev.hash === hash && prev.status !== 'error') {
      db.prepare('UPDATE files SET size = ?, mtime = ? WHERE id = ?').run(f.size, f.mtime, prev.id);
      return { status: prev.status as FileRecord['status'], changed: false, stale: 0 };
    }
    let parsed: ParsedFile;
    let status: FileRecord['status'] = 'indexed';
    if (!this.d.parsers.supports(ext)) {
      parsed = await this.d.parsers.parse(f.absPath, buffer, ext);
      status = 'unsupported';
    } else {
      try {
        parsed = await this.d.parsers.parse(f.absPath, buffer, ext);
        if (parsed.kind === 'image' || (parsed.chunks.length === 0 && parsed.limitation)) status = parsed.kind === 'image' ? 'indexed' : 'unsupported';
      } catch (e) {
        parsed = { kind: 'other', language: null, chunks: [], symbols: [], imports: [], text: null, limitation: `Parsing failed: ${(e as Error).message}` };
        status = 'error';
      }
    }
    const stale = db.transaction(() => {
      const fileId = this.upsertFile(workspaceId, f, ext, { kind: parsed.kind, language: parsed.language, status, limitation: parsed.limitation, hash });
      this.clearFileData(fileId);
      const insChunk = db.prepare('INSERT INTO chunks (workspace_id, file_id, ordinal, kind, title, start_line, end_line, page, locator, text, hash) VALUES (?,?,?,?,?,?,?,?,?,?,?)');
      const insFts = db.prepare('INSERT INTO chunks_fts (rowid, text, title, rel_path) VALUES (?,?,?,?)');
      parsed.chunks.forEach((c, i) => {
        const r = insChunk.run(workspaceId, fileId, i, c.kind, c.title, c.startLine, c.endLine, c.page, c.locator, c.text, sha256(c.text));
        insFts.run(r.lastInsertRowid, c.text, c.title ?? '', f.relPath);
      });
      const insSym = db.prepare('INSERT INTO symbols (workspace_id, file_id, name, kind, start_line, end_line, parent, exported) VALUES (?,?,?,?,?,?,?,?)');
      for (const s of parsed.symbols) insSym.run(workspaceId, fileId, s.name, s.kind, s.startLine, s.endLine, s.parent, s.exported ? 1 : 0);
      const insImp = db.prepare('INSERT INTO imports (workspace_id, file_id, specifier, names) VALUES (?,?,?,?)');
      for (const i of parsed.imports) insImp.run(workspaceId, fileId, i.specifier, JSON.stringify(i.names));
      return prev ? this.markDependentsStale(workspaceId, f.relPath, hash) : 0;
    })();
    return { status, changed: true, stale };
  }

  private upsertFile(workspaceId: string, f: ScannedFile, ext: string, v: { kind: FileRecord['kind']; language: string | null; status: FileRecord['status']; limitation: string | null; hash: string | null }): number {
    const row = this.d.db
      .prepare(`INSERT INTO files (workspace_id, rel_path, ext, kind, language, size, mtime, hash, status, limitation, indexed_at)
        VALUES (?,?,?,?,?,?,?,?,?,?,?)
        ON CONFLICT(workspace_id, rel_path) DO UPDATE SET ext=excluded.ext, kind=excluded.kind, language=excluded.language, size=excluded.size,
          mtime=excluded.mtime, hash=excluded.hash, status=excluded.status, limitation=excluded.limitation, indexed_at=excluded.indexed_at
        RETURNING id`)
      .get(workspaceId, f.relPath, ext, v.kind, v.language, f.size, f.mtime, v.hash, v.status, v.limitation, now()) as { id: number };
    return row.id;
  }

  private clearFileData(fileId: number) {
    const db = this.d.db;
    const ids = db.prepare('SELECT id FROM chunks WHERE file_id = ?').all(fileId) as Array<{ id: number }>;
    const del = db.prepare('DELETE FROM chunks_fts WHERE rowid = ?');
    for (const { id } of ids) del.run(id);
    db.prepare('DELETE FROM chunks WHERE file_id = ?').run(fileId);
    db.prepare('DELETE FROM symbols WHERE file_id = ?').run(fileId);
    db.prepare('DELETE FROM imports WHERE file_id = ?').run(fileId);
  }

  /** Marks memories and cached explanations that cite this file as stale. Returns the number of memories affected. */
  markDependentsStale(workspaceId: string, relPath: string, newHash: string | null): number {
    const db = this.d.db;
    db.prepare('DELETE FROM explanation_cache WHERE workspace_id = ? AND rel_path = ?').run(workspaceId, relPath);
    const res = db
      .prepare(`UPDATE memories SET stale = 1, updated_at = ? WHERE stale = 0 AND id IN (
        SELECT memory_id FROM memory_sources WHERE workspace_id = ? AND rel_path = ? AND (? IS NULL OR hash IS NULL OR hash != ?))`)
      .run(now(), workspaceId, relPath, newHash, newHash);
    return res.changes;
  }

  removeFile(workspaceId: string, relPath: string): number {
    const db = this.d.db;
    const row = db.prepare('SELECT id FROM files WHERE workspace_id = ? AND rel_path = ?').get(workspaceId, relPath) as { id: number } | undefined;
    if (!row) return 0;
    return db.transaction(() => {
      this.clearFileData(row.id);
      db.prepare('DELETE FROM files WHERE id = ?').run(row.id);
      return this.markDependentsStale(workspaceId, relPath, null);
    })();
  }

  resolveAllImports(workspaceId: string): void {
    const db = this.d.db;
    const files = new Set((db.prepare('SELECT rel_path FROM files WHERE workspace_id = ?').all(workspaceId) as Array<{ rel_path: string }>).map((r) => r.rel_path));
    const rows = db.prepare('SELECT i.id, i.specifier, f.rel_path, f.language FROM imports i JOIN files f ON f.id = i.file_id WHERE i.workspace_id = ?').all(workspaceId) as Array<{ id: number; specifier: string; rel_path: string; language: string | null }>;
    const upd = db.prepare('UPDATE imports SET resolved_rel_path = ? WHERE id = ?');
    db.transaction(() => {
      for (const r of rows) upd.run(resolveImport(r.rel_path, r.specifier, r.language, files), r.id);
    })();
  }
}
