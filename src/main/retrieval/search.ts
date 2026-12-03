import type { SearchHit, SourceRef } from '@shared/types';
import type { DB } from '../database/db';
import { estimateTokens } from '../util';

export type QueryEmbedder = (workspaceId: string, text: string) => Promise<{ model: string; vector: Float32Array } | null>;

const STOP = new Set(['the', 'a', 'an', 'is', 'are', 'of', 'to', 'in', 'and', 'or', 'how', 'what', 'why', 'does', 'do', 'where', 'this', 'that', 'it', 'for', 'on', 'with', 'be', 'can', 'i', 'me', 'my', 'explain', 'about', 'which', 'when', 'should', 'happens', 'work', 'works']);

/** Turns free text into a safe FTS5 MATCH expression (no operators from user input survive). */
export function toFtsQuery(input: string): string | null {
  const tokens = input
    .split(/[^\p{L}\p{N}_]+/u)
    .flatMap((t) => (t.includes('_') ? [t, ...t.split('_')] : [t]))
    .flatMap((t) => splitCamel(t))
    .map((t) => t.toLowerCase())
    .filter((t) => t.length > 1 && !STOP.has(t))
    .slice(0, 16);
  const unique = [...new Set(tokens)];
  if (!unique.length) return null;
  return unique.map((t) => `"${t.replace(/"/g, '')}"*`).join(' OR ');
}

/** "getUserName" -> ["getUserName", "get", "User", "Name"] so identifiers match their parts. */
function splitCamel(t: string): string[] {
  const parts = t.split(/(?<=[a-z0-9])(?=[A-Z])|(?<=[A-Z])(?=[A-Z][a-z])/);
  return parts.length > 1 ? [t, ...parts] : [t];
}

export function encodeVector(v: Float32Array): Buffer {
  return Buffer.from(v.buffer, v.byteOffset, v.byteLength);
}
export function decodeVector(b: Buffer): Float32Array {
  const copy = Buffer.from(b);
  return new Float32Array(copy.buffer, copy.byteOffset, copy.byteLength / 4);
}
export function cosine(a: Float32Array, b: Float32Array): number {
  let dot = 0, na = 0, nb = 0;
  const n = Math.min(a.length, b.length);
  for (let i = 0; i < n; i++) { dot += a[i]! * b[i]!; na += a[i]! * a[i]!; nb += b[i]! * b[i]!; }
  return na && nb ? dot / Math.sqrt(na * nb) : 0;
}

interface ChunkRow { id: number; file_id: number; rel_path: string; title: string | null; text: string; start_line: number | null; end_line: number | null; page: number | null; locator: string | null }

export class SearchService {
  constructor(private readonly db: DB, private readonly embedQuery?: QueryEmbedder) {}

  async search(workspaceId: string, query: string, limit = 20, opts: { semantic?: boolean } = {}): Promise<SearchHit[]> {
    const ranked = new Map<number, { score: number; via: Set<SearchHit['via'][number]> }>();
    const add = (id: number, rank: number, via: SearchHit['via'][number], weight = 1) => {
      const e = ranked.get(id) ?? { score: 0, via: new Set() };
      e.score += weight / (60 + rank); // reciprocal rank fusion
      e.via.add(via);
      ranked.set(id, e);
    };

    const fts = toFtsQuery(query);
    if (fts) {
      const rows = this.db
        .prepare(`SELECT c.id FROM chunks_fts f JOIN chunks c ON c.id = f.rowid
                  WHERE chunks_fts MATCH ? AND c.workspace_id = ? ORDER BY bm25(chunks_fts, 1.0, 2.0, 1.5) LIMIT ?`)
        .all(fts, workspaceId, limit * 3) as Array<{ id: number }>;
      rows.forEach((r, i) => add(r.id, i, 'lexical', 1));
    }

    // Filename and symbol-name matches are strong signals in code projects.
    const words = query.split(/\s+/).filter((w) => w.length > 2).slice(0, 6);
    for (const w of words) {
      const like = `%${w.replace(/[%_]/g, '')}%`;
      const byName = this.db.prepare('SELECT c.id FROM chunks c JOIN files f ON f.id = c.file_id WHERE c.workspace_id = ? AND f.rel_path LIKE ? ORDER BY c.ordinal LIMIT 3').all(workspaceId, like) as Array<{ id: number }>;
      byName.forEach((r, i) => add(r.id, i, 'filename', 0.8));
      const bySym = this.db.prepare(`SELECT c.id FROM symbols s JOIN chunks c ON c.file_id = s.file_id AND c.start_line <= s.start_line AND c.end_line >= s.start_line
                                     WHERE s.workspace_id = ? AND s.name LIKE ? LIMIT 4`).all(workspaceId, like) as Array<{ id: number }>;
      bySym.forEach((r, i) => add(r.id, i, 'lexical', 1.2));
    }

    if (opts.semantic !== false && this.embedQuery) {
      const q = await this.embedQuery(workspaceId, query).catch(() => null);
      if (q) {
        const rows = this.db.prepare('SELECT chunk_id, vector FROM embeddings WHERE workspace_id = ? AND model = ?').all(workspaceId, q.model) as Array<{ chunk_id: number; vector: Buffer }>;
        const scored = rows.map((r) => ({ id: r.chunk_id, s: cosine(q.vector, decodeVector(r.vector)) })).sort((a, b) => b.s - a.s).slice(0, limit * 2);
        scored.forEach((r, i) => { if (r.s > 0.2) add(r.id, i, 'semantic', 1); });
      }
    }

    const top = [...ranked.entries()].sort((a, b) => b[1].score - a[1].score).slice(0, limit);
    if (!top.length) return [];
    const ids = top.map(([id]) => id);
    const rows = this.db
      .prepare(`SELECT c.id, c.file_id, f.rel_path, c.title, c.text, c.start_line, c.end_line, c.page, c.locator
                FROM chunks c JOIN files f ON f.id = c.file_id WHERE c.id IN (${ids.map(() => '?').join(',')})`)
      .all(...ids) as ChunkRow[];
    const byId = new Map(rows.map((r) => [r.id, r]));
    const terms = (fts ?? '').replace(/["*]/g, '').split(' OR ').filter(Boolean);
    return top.flatMap(([id, e]) => {
      const r = byId.get(id);
      if (!r) return [];
      return [{
        chunkId: r.id, fileId: r.file_id, relPath: r.rel_path, title: r.title, snippet: snippet(r.text, terms), startLine: r.start_line,
        endLine: r.end_line, page: r.page, locator: r.locator, score: e.score, via: [...e.via],
      }];
    });
  }

  /**
   * Packs the most relevant passages into a token budget, removing duplicates and overlapping ranges.
   * Each passage is prefixed with a citation tag the model is instructed to reuse.
   */
  async context(workspaceId: string, query: string, tokenBudget: number, extra: SearchHit[] = []): Promise<{ text: string; refs: SourceRef[]; tokens: number }> {
    const hits = [...extra, ...(await this.search(workspaceId, query, 24))];
    const seen = new Set<number>();
    const ranges: SourceRef[] = [];
    const parts: string[] = [];
    let used = 0;
    for (const h of hits) {
      if (seen.has(h.chunkId)) continue;
      seen.add(h.chunkId);
      const overlaps = ranges.some((r) => r.relPath === h.relPath && r.startLine && h.startLine && h.endLine && r.endLine && h.startLine <= r.endLine && h.endLine >= r.startLine);
      if (overlaps) continue;
      const full = (this.db.prepare('SELECT text FROM chunks WHERE id = ?').get(h.chunkId) as { text: string } | undefined)?.text ?? h.snippet;
      const tag = citeTag({ relPath: h.relPath, startLine: h.startLine ?? undefined, endLine: h.endLine ?? undefined, page: h.page ?? undefined });
      const block = `<<SOURCE ${tag}${h.title ? ` — ${h.title}` : ''}>>\n${numberLines(full, h.startLine)}\n<<END SOURCE>>`;
      const cost = estimateTokens(block);
      if (used + cost > tokenBudget) {
        if (used === 0) { parts.push(block.slice(0, tokenBudget * 4)); used = tokenBudget; }
        break;
      }
      parts.push(block);
      used += cost;
      ranges.push({ relPath: h.relPath, startLine: h.startLine ?? undefined, endLine: h.endLine ?? undefined, page: h.page ?? undefined });
    }
    return { text: parts.join('\n\n'), refs: ranges, tokens: used };
  }
}

export function citeTag(r: SourceRef): string {
  if (r.startLine && r.endLine) return `[[${r.relPath}:${r.startLine}-${r.endLine}]]`;
  if (r.startLine) return `[[${r.relPath}:${r.startLine}]]`;
  if (r.page) return `[[${r.relPath}#page=${r.page}]]`;
  return `[[${r.relPath}]]`;
}

export function numberLines(text: string, start: number | null): string {
  if (!start) return text;
  return text.split('\n').map((l, i) => `${String(start + i).padStart(4)}| ${l}`).join('\n');
}

function snippet(text: string, terms: string[]): string {
  const lines = text.split('\n');
  let best = 0, bestScore = -1;
  lines.forEach((l, i) => {
    const low = l.toLowerCase();
    const s = terms.reduce((n, t) => n + (low.includes(t) ? 1 : 0), 0);
    if (s > bestScore) { bestScore = s; best = i; }
  });
  return lines.slice(Math.max(0, best - 1), best + 3).join('\n').slice(0, 400);
}
