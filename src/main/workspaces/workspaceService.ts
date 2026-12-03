import { copyFileSync, existsSync, mkdirSync, statSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import type { Workspace, WorkspaceType } from '@shared/types';
import type { DB } from '../database/db';
import { json } from '../database/db';
import { isBinaryExt, isSensitiveName } from '../security/sensitive';
import { SeanceError, newId, now } from '../util';

interface Row {
  id: string; name: string; type: WorkspaceType; icon: string; description: string; root_path: string | null;
  topic: string | null; managed_root: number; exclusions: string; state: string | null; created_at: number;
  updated_at: number; last_opened_at: number | null;
}

export interface SavedState { openFile: string | null; line: number | null; conversationId: string | null; conceptId: string | null; page: string }

const toWorkspace = (r: Row): Workspace => ({
  id: r.id, name: r.name, type: r.type, icon: r.icon, description: r.description, rootPath: r.root_path,
  topic: r.topic, exclusions: json<string[]>(r.exclusions, []), createdAt: r.created_at, updatedAt: r.updated_at,
  lastOpenedAt: r.last_opened_at,
});

export class WorkspaceService {
  constructor(private readonly db: DB, private readonly dataDir: string) {}

  list(): Workspace[] {
    return (this.db.prepare('SELECT * FROM workspaces ORDER BY COALESCE(last_opened_at, created_at) DESC').all() as Row[]).map(toWorkspace);
  }

  get(id: string): Workspace {
    const row = this.db.prepare('SELECT * FROM workspaces WHERE id = ?').get(id) as Row | undefined;
    if (!row) throw new SeanceError('not_found', 'Workspace not found');
    return toWorkspace(row);
  }

  /** Returns the canonical root for file access, or null for concept workspaces without files. */
  root(id: string): string | null {
    return this.get(id).rootPath;
  }

  create(input: { name: string; type: WorkspaceType; icon: string; description: string; rootPath: string | null; topic: string | null }): Workspace {
    const id = newId('ws');
    let rootPath = input.rootPath ? resolve(input.rootPath) : null;
    let managed = 0;
    if (rootPath) {
      if (!existsSync(rootPath) || !statSync(rootPath).isDirectory()) throw new SeanceError('invalid_root', 'Folder does not exist');
    } else if (input.type !== 'concept') {
      // Document-import workspaces get a managed folder owned by SÉANCE.
      rootPath = join(this.dataDir, 'workspaces', id, 'library');
      mkdirSync(rootPath, { recursive: true });
      managed = 1;
    }
    const t = now();
    this.db
      .prepare('INSERT INTO workspaces (id, name, type, icon, description, root_path, topic, managed_root, exclusions, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)')
      .run(id, input.name, input.type, input.icon, input.description, rootPath, input.topic, managed, '[]', t, t);
    return this.get(id);
  }

  update(id: string, patch: { name?: string; icon?: string; description?: string; exclusions?: string[] }): Workspace {
    const ws = this.get(id);
    this.db
      .prepare('UPDATE workspaces SET name = ?, icon = ?, description = ?, exclusions = ?, updated_at = ? WHERE id = ?')
      .run(patch.name ?? ws.name, patch.icon ?? ws.icon, patch.description ?? ws.description, JSON.stringify(patch.exclusions ?? ws.exclusions), now(), id);
    return this.get(id);
  }

  delete(id: string): void {
    // Removes SÉANCE's records only. The user's project folder is never touched.
    this.db.prepare('DELETE FROM workspaces WHERE id = ?').run(id);
  }

  markOpened(id: string): { previous: number | null } {
    const previous = this.get(id).lastOpenedAt;
    this.db.prepare('UPDATE workspaces SET last_opened_at = ? WHERE id = ?').run(now(), id);
    return { previous };
  }

  saveState(id: string, state: SavedState): void {
    this.db.prepare('UPDATE workspaces SET state = ? WHERE id = ?').run(JSON.stringify(state), id);
  }

  loadState(id: string): SavedState | null {
    const row = this.db.prepare('SELECT state FROM workspaces WHERE id = ?').get(id) as { state: string | null } | undefined;
    return json<SavedState | null>(row?.state, null);
  }

  isManaged(id: string): boolean {
    const row = this.db.prepare('SELECT managed_root FROM workspaces WHERE id = ?').get(id) as { managed_root: number } | undefined;
    return row?.managed_root === 1;
  }

  /** Copies user-picked files into a managed library folder. Source files are never modified. */
  importFiles(id: string, paths: string[]): { imported: number; rejected: Array<{ path: string; reason: string }> } {
    const ws = this.get(id);
    if (!ws.rootPath) throw new SeanceError('no_root', 'This workspace has no file library');
    const target = this.isManaged(id) ? ws.rootPath : join(ws.rootPath, '.seance-imports');
    if (!this.isManaged(id)) {
      throw new SeanceError('not_managed', 'Files can only be imported into document workspaces. Add them to the project folder instead.');
    }
    mkdirSync(target, { recursive: true });
    const rejected: Array<{ path: string; reason: string }> = [];
    let imported = 0;
    for (const p of paths) {
      const name = basename(p);
      const ext = name.includes('.') ? name.split('.').pop()!.toLowerCase() : '';
      try {
        const st = statSync(p);
        if (!st.isFile()) { rejected.push({ path: p, reason: 'Not a file' }); continue; }
        if (isSensitiveName(name)) { rejected.push({ path: p, reason: 'Looks like a credential or secret file' }); continue; }
        if (isBinaryExt(ext)) { rejected.push({ path: p, reason: 'Binary or archive file' }); continue; }
        if (st.size > 200 * 1024 * 1024) { rejected.push({ path: p, reason: 'Larger than 200 MB' }); continue; }
        let dest = join(target, name);
        let n = 1;
        while (existsSync(dest)) dest = join(target, name.replace(/(\.[^.]*)?$/, (m) => ` (${n++})${m}`));
        copyFileSync(p, dest);
        imported++;
      } catch (e) {
        rejected.push({ path: p, reason: (e as Error).message });
      }
    }
    return { imported, rejected };
  }
}
