import { stat } from 'node:fs/promises';
import type { GhostFinding, GraphEdge, GraphNode, ResurrectionReport } from '@shared/types';
import type { DB } from '../database/db';
import { json } from '../database/db';
import { resolveInside } from '../security/pathGuard';

const MAX_NODES = 1500;

export class GraphService {
  constructor(private readonly db: DB) {}

  soulMap(workspaceId: string, include: string[]): { nodes: GraphNode[]; edges: GraphEdge[]; truncated: boolean } {
    const nodes: GraphNode[] = [];
    const edges: GraphEdge[] = [];
    let truncated = false;
    const push = (n: GraphNode) => { if (nodes.length >= MAX_NODES) { truncated = true; return false; } nodes.push(n); return true; };

    if (include.includes('files') || include.includes('directories')) {
      const files = this.db.prepare("SELECT id, rel_path, language, kind, status, explored FROM files WHERE workspace_id = ? AND status != 'skipped' ORDER BY rel_path").all(workspaceId) as Array<{ id: number; rel_path: string; language: string | null; kind: string; status: string; explored: number }>;
      const dirs = new Set<string>();
      for (const f of files) {
        const dir = f.rel_path.includes('/') ? f.rel_path.slice(0, f.rel_path.lastIndexOf('/')) : '.';
        if (include.includes('directories') && !dirs.has(dir)) {
          dirs.add(dir);
          push({ id: `d:${dir}`, type: 'directory', label: dir, group: dir.split('/')[0]! });
        }
        if (!push({ id: `f:${f.rel_path}`, type: 'file', label: f.rel_path.split('/').pop()!, group: dir.split('/')[0]!, ref: { relPath: f.rel_path }, meta: { language: f.language ?? '', kind: f.kind, status: f.status, explored: !!f.explored } })) break;
        if (include.includes('directories')) edges.push({ id: `c:${dir}->${f.rel_path}`, source: `d:${dir}`, target: `f:${f.rel_path}`, kind: 'contains', verified: true });
      }
      const imps = this.db.prepare('SELECT DISTINCT f.rel_path src, i.resolved_rel_path dst FROM imports i JOIN files f ON f.id = i.file_id WHERE i.workspace_id = ? AND i.resolved_rel_path IS NOT NULL').all(workspaceId) as Array<{ src: string; dst: string }>;
      const ids = new Set(nodes.map((n) => n.id));
      for (const i of imps) if (ids.has(`f:${i.src}`) && ids.has(`f:${i.dst}`) && i.src !== i.dst) edges.push({ id: `i:${i.src}->${i.dst}`, source: `f:${i.src}`, target: `f:${i.dst}`, kind: 'imports', verified: true });
    }
    if (include.includes('symbols')) {
      const syms = this.db.prepare("SELECT s.id, s.name, s.kind, s.start_line, s.end_line, f.rel_path FROM symbols s JOIN files f ON f.id = s.file_id WHERE s.workspace_id = ? AND s.parent IS NULL AND s.exported = 1 LIMIT 600").all(workspaceId) as Array<{ id: number; name: string; kind: string; start_line: number; end_line: number; rel_path: string }>;
      for (const s of syms) {
        if (!push({ id: `s:${s.id}`, type: 'symbol', label: s.name, group: s.kind, ref: { relPath: s.rel_path, startLine: s.start_line, endLine: s.end_line }, meta: { kind: s.kind } })) break;
        edges.push({ id: `cs:${s.id}`, source: `f:${s.rel_path}`, target: `s:${s.id}`, kind: 'contains', verified: true });
      }
    }
    if (include.includes('concepts')) {
      const cs = this.db.prepare('SELECT id, name, summary, parent_id, prerequisites, origin, viewed FROM concepts WHERE workspace_id = ?').all(workspaceId) as Array<{ id: string; name: string; summary: string; parent_id: string | null; prerequisites: string; origin: string; viewed: number }>;
      for (const c of cs) {
        if (!push({ id: `c:${c.id}`, type: 'concept', label: c.name, group: 'concept', meta: { summary: c.summary, origin: c.origin, viewed: c.viewed } })) break;
        if (c.parent_id) edges.push({ id: `p:${c.parent_id}->${c.id}`, source: `c:${c.parent_id}`, target: `c:${c.id}`, kind: 'contains', verified: c.origin === 'user' });
        for (const p of json<string[]>(c.prerequisites, [])) edges.push({ id: `pre:${p}->${c.id}`, source: `c:${p}`, target: `c:${c.id}`, kind: 'prerequisite', verified: false });
      }
    }
    if (include.includes('notes')) {
      const ms = this.db.prepare("SELECT id, title, sources, stale, agent_id FROM memories WHERE workspace_id = ? AND type IN ('semantic','procedural') ORDER BY pinned DESC, updated_at DESC LIMIT 200").all(workspaceId) as Array<{ id: string; title: string; sources: string; stale: number; agent_id: string | null }>;
      const ids = new Set(nodes.map((n) => n.id));
      for (const m of ms) {
        if (!push({ id: `m:${m.id}`, type: 'note', label: m.title, group: 'note', meta: { stale: !!m.stale } })) break;
        for (const s of json<Array<{ relPath: string }>>(m.sources, [])) {
          if (ids.has(`f:${s.relPath}`)) edges.push({ id: `r:${m.id}->${s.relPath}`, source: `m:${m.id}`, target: `f:${s.relPath}`, kind: 'references', verified: true });
        }
      }
    }
    const ids = new Set(nodes.map((n) => n.id));
    return { nodes, edges: dedupe(edges).filter((e) => ids.has(e.source) && ids.has(e.target)), truncated };
  }

  /** Ghost Files: heuristic findings are labelled as such; only mechanically certain ones are "confirmed". */
  ghosts(workspaceId: string): GhostFinding[] {
    const out: GhostFinding[] = [];
    const files = this.db.prepare("SELECT id, rel_path, kind, language, explored FROM files WHERE workspace_id = ? AND status = 'indexed'").all(workspaceId) as Array<{ id: number; rel_path: string; kind: string; language: string | null; explored: number }>;
    const imported = new Set((this.db.prepare('SELECT DISTINCT resolved_rel_path p FROM imports WHERE workspace_id = ? AND resolved_rel_path IS NOT NULL').all(workspaceId) as Array<{ p: string }>).map((r) => r.p));
    const entryLike = /(^|\/)(index|main|app|cli|server|__init__|__main__|setup|conftest|vite\.config|electron\.vite\.config|.*\.test|.*\.spec|test_.*)\.[a-z]+$/i;
    const resolvable = new Set(['typescript', 'javascript', 'python']);
    const codeFiles = files.filter((f) => f.kind === 'code' && f.language && resolvable.has(f.language));
    for (const f of codeFiles) {
      if (!imported.has(f.rel_path) && !entryLike.test(f.rel_path) && !/(^|\/)(tests?|scripts|examples?|docs)\//.test(f.rel_path)) {
        out.push({ kind: 'unreferenced_file', confidence: 'heuristic', title: f.rel_path, detail: 'No statically resolved import points here. It may be an entry point, loaded dynamically, or dead code.', refs: [{ relPath: f.rel_path }] });
      }
    }
    // Exported symbols whose name appears in no other indexed chunk.
    const syms = this.db.prepare("SELECT s.name, s.kind, s.start_line, s.end_line, f.rel_path, f.id fid FROM symbols s JOIN files f ON f.id = s.file_id WHERE s.workspace_id = ? AND s.exported = 1 AND s.parent IS NULL AND length(s.name) > 3 LIMIT 400").all(workspaceId) as Array<{ name: string; kind: string; start_line: number; end_line: number; rel_path: string; fid: number }>;
    const used = this.db.prepare(`SELECT 1 FROM chunks_fts f JOIN chunks c ON c.id = f.rowid WHERE chunks_fts MATCH ? AND c.workspace_id = ? AND c.file_id != ? LIMIT 1`);
    for (const s of syms) {
      if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(s.name)) continue;
      const hit = used.get(`"${s.name}"`, workspaceId, s.fid);
      if (!hit) out.push({ kind: 'unused_symbol', confidence: 'heuristic', title: `${s.kind} ${s.name}`, detail: `Exported from ${s.rel_path} but its name appears in no other indexed file.`, refs: [{ relPath: s.rel_path, startLine: s.start_line, endLine: s.end_line }] });
      if (out.length > 300) break;
    }
    // Unexplored modules: directories where no file has been opened or read by an agent.
    const dirs = new Map<string, { total: number; explored: number }>();
    for (const f of files) {
      const d = f.rel_path.includes('/') ? f.rel_path.split('/').slice(0, 2).join('/').replace(/\/[^/]*\.[^/]*$/, '') : '.';
      const e = dirs.get(d) ?? { total: 0, explored: 0 };
      e.total++; if (f.explored) e.explored++;
      dirs.set(d, e);
    }
    for (const [d, e] of dirs) if (e.total >= 3 && e.explored === 0) out.push({ kind: 'unexplored_module', confidence: 'confirmed', title: d, detail: `${e.total} files you have not opened yet.`, refs: [{ relPath: d }] });
    // Missing docs: directories with code but no README.
    const readmeDirs = new Set(files.filter((f) => /(^|\/)readme(\.[a-z]+)?$/i.test(f.rel_path)).map((f) => (f.rel_path.includes('/') ? f.rel_path.slice(0, f.rel_path.lastIndexOf('/')) : '.')));
    if (!readmeDirs.has('.') && files.length) out.push({ kind: 'missing_docs', confidence: 'confirmed', title: 'No top-level README', detail: 'The project root has no README file.', refs: [] });
    // Circular dependencies (confirmed from resolved imports).
    const graph = new Map<string, string[]>();
    for (const r of this.db.prepare('SELECT DISTINCT f.rel_path s, i.resolved_rel_path d FROM imports i JOIN files f ON f.id = i.file_id WHERE i.workspace_id = ? AND i.resolved_rel_path IS NOT NULL').all(workspaceId) as Array<{ s: string; d: string }>) {
      graph.set(r.s, [...(graph.get(r.s) ?? []), r.d]);
    }
    for (const cycle of findCycles(graph).slice(0, 20)) {
      out.push({ kind: 'circular_dependency', confidence: 'confirmed', title: cycle.join(' → '), detail: 'These files import each other in a loop (static imports).', refs: cycle.map((p) => ({ relPath: p })) });
    }
    // Broken relative imports.
    const broken = this.db.prepare("SELECT f.rel_path, i.specifier FROM imports i JOIN files f ON f.id = i.file_id WHERE i.workspace_id = ? AND i.resolved_rel_path IS NULL AND i.specifier LIKE '.%' AND f.language IN ('typescript','javascript') LIMIT 50").all(workspaceId) as Array<{ rel_path: string; specifier: string }>;
    for (const b of broken) out.push({ kind: 'broken_reference', confidence: 'heuristic', title: `${b.rel_path} → ${b.specifier}`, detail: 'Relative import could not be resolved to an indexed file (it may be excluded, generated or an asset).', refs: [{ relPath: b.rel_path }] });
    // Stale explanations.
    for (const m of this.db.prepare('SELECT id, title, sources FROM memories WHERE workspace_id = ? AND stale = 1 LIMIT 50').all(workspaceId) as Array<{ id: string; title: string; sources: string }>) {
      out.push({ kind: 'stale_explanation', confidence: 'confirmed', title: m.title, detail: 'A source file this explanation cites has changed since it was saved.', refs: json(m.sources, []) });
    }
    return out;
  }

  async resurrection(workspaceId: string, root: string | null, lastOpenedAt: number | null, state: { openFile: string | null; conversationId: string | null; conceptId: string | null } | null): Promise<ResurrectionReport> {
    const changed: ResurrectionReport['changedFiles'] = [];
    if (root && lastOpenedAt) {
      const files = this.db.prepare('SELECT rel_path, mtime FROM files WHERE workspace_id = ?').all(workspaceId) as Array<{ rel_path: string; mtime: number }>;
      for (const f of files.slice(0, 20000)) {
        try {
          const st = await stat(resolveInside(root, f.rel_path));
          if (Math.floor(st.mtimeMs) !== f.mtime) changed.push({ relPath: f.rel_path, change: 'modified' });
        } catch {
          changed.push({ relPath: f.rel_path, change: 'deleted' });
        }
        if (changed.length >= 200) break;
      }
    }
    const stale = this.db.prepare('SELECT id, title FROM memories WHERE workspace_id = ? AND stale = 1 ORDER BY updated_at DESC LIMIT 20').all(workspaceId) as Array<{ id: string; title: string }>;
    const conv = (state?.conversationId
      ? this.db.prepare('SELECT id, title FROM conversations WHERE id = ?').get(state.conversationId)
      : this.db.prepare('SELECT id, title FROM conversations WHERE workspace_id = ? ORDER BY updated_at DESC LIMIT 1').get(workspaceId)) as { id: string; title: string } | undefined;
    const lastMsg = conv ? (this.db.prepare("SELECT content FROM messages WHERE conversation_id = ? AND role = 'assistant' ORDER BY created_at DESC LIMIT 1").get(conv.id) as { content: string } | undefined) : undefined;
    const concept = (state?.conceptId
      ? this.db.prepare('SELECT id, name FROM concepts WHERE id = ?').get(state.conceptId)
      : this.db.prepare('SELECT id, name FROM concepts WHERE workspace_id = ? AND last_studied_at IS NOT NULL ORDER BY last_studied_at DESC LIMIT 1').get(workspaceId)) as { id: string; name: string } | undefined;
    const recs: string[] = [];
    if (changed.length) recs.push(`${changed.length} file(s) changed while you were away. Reindex to refresh explanations.`);
    if (stale.length) recs.push(`${stale.length} saved explanation(s) are stale. Review them in the Grimoire.`);
    if (state?.openFile) recs.push(`Continue reading ${state.openFile}.`);
    if (concept) recs.push(`Resume studying "${concept.name}".`);
    if (conv) recs.push(`Continue the conversation "${conv.title}".`);
    if (!recs.length) recs.push('Start by asking the Coven how this workspace is organised.');
    return {
      workspaceId, lastOpenedAt, changedFiles: changed, staleMemories: stale, lastConversation: conv ? { id: conv.id, title: conv.title, lastMessage: lastMsg?.content.slice(0, 400) ?? null } : null,
      lastConcept: concept ?? null, lastOpenFile: state?.openFile ?? null, recommendations: recs,
    };
  }
}

function dedupe(edges: GraphEdge[]): GraphEdge[] {
  const seen = new Set<string>();
  return edges.filter((e) => (seen.has(e.id) ? false : (seen.add(e.id), true)));
}

/** Finds simple cycles (bounded) using DFS with a recursion stack. */
export function findCycles(graph: Map<string, string[]>): string[][] {
  const cycles: string[][] = [];
  const seen = new Set<string>();
  const stack: string[] = [];
  const onStack = new Set<string>();
  const keys = new Set<string>();
  const visit = (n: string) => {
    if (cycles.length >= 50) return;
    seen.add(n); stack.push(n); onStack.add(n);
    for (const m of graph.get(n) ?? []) {
      if (onStack.has(m)) {
        const cyc = stack.slice(stack.indexOf(m));
        const key = [...cyc].sort().join('|');
        if (!keys.has(key)) { keys.add(key); cycles.push([...cyc, m]); }
      } else if (!seen.has(m)) visit(m);
    }
    stack.pop(); onStack.delete(n);
  };
  for (const n of graph.keys()) if (!seen.has(n)) visit(n);
  return cycles;
}
