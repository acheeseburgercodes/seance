import { readFileSync } from 'node:fs';
import type { SourceRef, VerifiedCitation } from '@shared/types';
import type { DB } from '../../database/db';
import { resolveInside } from '../../security/pathGuard';

const TAG = /\[\[([^\]\n]+?)\]\]/g;

/** Parses [[path:10-20]], [[path:10]], [[path#page=3]] and [[path]] citation tags. */
export function parseCitations(text: string): SourceRef[] {
  const out: SourceRef[] = [];
  const seen = new Set<string>();
  for (const m of text.matchAll(TAG)) {
    const raw = m[1]!.trim();
    let ref: SourceRef | null = null;
    const page = /^(.+?)#page=(\d+)$/.exec(raw);
    const lines = /^(.+?):(\d+)(?:\s*-\s*(\d+))?$/.exec(raw);
    if (page) ref = { relPath: page[1]!, page: Number(page[2]) };
    else if (lines) ref = { relPath: lines[1]!, startLine: Number(lines[2]), endLine: Number(lines[3] ?? lines[2]) };
    else if (/[./]/.test(raw) && !/\s/.test(raw)) ref = { relPath: raw };
    if (!ref) continue;
    ref.relPath = ref.relPath.replace(/\\/g, '/').replace(/^\.\//, '');
    const key = JSON.stringify(ref);
    if (!seen.has(key)) { seen.add(key); out.push(ref); }
  }
  return out;
}

/**
 * Mechanical verification: the cited file must be indexed in this workspace and the line/page range must exist
 * in the current version. This checks that citations point somewhere real; it does not prove the claim is correct.
 */
export function verifyCitations(db: DB, workspaceId: string, root: string | null, refs: SourceRef[], retrievedHashes: Map<string, string>): VerifiedCitation[] {
  return refs.map((r): VerifiedCitation => {
    const f = db.prepare('SELECT id, hash, ext FROM files WHERE workspace_id = ? AND rel_path = ?').get(workspaceId, r.relPath) as { id: number; hash: string | null; ext: string } | undefined;
    if (!f) return { ...r, status: 'missing_file', note: 'No such file in this workspace' };
    const stale = retrievedHashes.has(r.relPath) && retrievedHashes.get(r.relPath) !== f.hash;
    if (r.page) {
      const max = (db.prepare('SELECT MAX(page) p FROM chunks WHERE file_id = ?').get(f.id) as { p: number | null }).p ?? 0;
      if (r.page > max) return { ...r, hash: f.hash ?? undefined, status: 'out_of_range', note: `Document has ${max} page(s) with text` };
    }
    if (r.startLine) {
      let lineCount = 0;
      try {
        if (root && !['pdf', 'docx', 'pptx', 'xlsx', 'ipynb', 'docm', 'pptm', 'xlsm'].includes(f.ext)) {
          lineCount = readFileSync(resolveInside(root, r.relPath), 'utf8').split('\n').length;
        } else {
          lineCount = (db.prepare('SELECT MAX(end_line) l FROM chunks WHERE file_id = ?').get(f.id) as { l: number | null }).l ?? 0;
        }
      } catch {
        return { ...r, status: 'missing_file', note: 'File could not be read' };
      }
      if (r.startLine > lineCount || (r.endLine ?? r.startLine) > lineCount + 1) return { ...r, hash: f.hash ?? undefined, status: 'out_of_range', note: `File has ${lineCount} lines` };
    }
    return { ...r, hash: f.hash ?? undefined, status: stale ? 'stale' : 'verified', note: stale ? 'File changed after it was read' : undefined };
  });
}
