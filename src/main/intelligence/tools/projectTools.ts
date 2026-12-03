import { readFileSync } from 'node:fs';
import { z } from 'zod';
import type { AgentConfig, SourceRef, ToolName } from '@shared/types';
import type { DB } from '../../database/db';
import type { Grimoire } from '../../memory/grimoire';
import type { SearchService } from '../../retrieval/search';
import { numberLines } from '../../retrieval/search';
import { evaluateMath } from '../../academic/math';
import { resolveInside } from '../../security/pathGuard';
import { isSensitivePath, redactSecrets } from '../../security/sensitive';
import { SeanceError, sha256, truncate } from '../../util';
import type { ToolSpec } from '../providers/types';

export interface ToolContext {
  workspaceId: string;
  root: string | null;
  agent: Pick<AgentConfig, 'id' | 'allowedTools' | 'memoryPolicy'>;
  /** External runtimes (Hermes, external agents) only see memories the user marked shareable. */
  external: boolean;
  executionId: string | null;
}

export interface ToolOutcome { output: string; refs: SourceRef[] }

interface ToolDef<A extends z.ZodTypeAny> {
  name: ToolName;
  description: string;
  args: A;
  run(ctx: ToolContext, args: z.infer<A>): Promise<ToolOutcome> | ToolOutcome;
}

const MAX_OUTPUT = 12_000;

/** Read-only, workspace-scoped project tools. No tool can write to the project, run commands or reach other folders. */
export class ProjectTools {
  private defs = new Map<ToolName, ToolDef<z.ZodTypeAny>>();

  constructor(private readonly db: DB, private readonly search: SearchService, private readonly grimoire: Grimoire) {
    const add = <A extends z.ZodTypeAny>(d: ToolDef<A>) => this.defs.set(d.name, d as unknown as ToolDef<z.ZodTypeAny>);

    add({
      name: 'list_project_files',
      description: 'List indexed files in the workspace, optionally under a folder prefix.',
      args: z.object({ prefix: z.string().max(512).optional(), limit: z.number().int().min(1).max(500).default(200) }),
      run: (ctx, a) => {
        const rows = this.db.prepare(`SELECT rel_path, language, status, size FROM files WHERE workspace_id = ? AND rel_path LIKE ? ORDER BY rel_path LIMIT ?`)
          .all(ctx.workspaceId, `${(a.prefix ?? '').replace(/[%_]/g, '')}%`, a.limit) as Array<{ rel_path: string; language: string | null; status: string; size: number }>;
        return { output: rows.map((r) => `${r.rel_path}\t${r.language ?? '-'}\t${r.status}\t${r.size}B`).join('\n') || '(no files)', refs: [] };
      },
    });

    add({
      name: 'search_project',
      description: 'Keyword and semantic search across indexed project files and documents. Returns passages with file:line citations.',
      args: z.object({ query: z.string().min(1).max(300), limit: z.number().int().min(1).max(20).default(8) }),
      run: async (ctx, a) => {
        const hits = await this.search.search(ctx.workspaceId, a.query, a.limit);
        const refs = hits.map((h) => ({ relPath: h.relPath, startLine: h.startLine ?? undefined, endLine: h.endLine ?? undefined, page: h.page ?? undefined }));
        return { output: hits.map((h) => `[[${h.relPath}${h.startLine ? `:${h.startLine}-${h.endLine}` : h.page ? `#page=${h.page}` : ''}]] ${h.title ?? ''}\n${h.snippet}`).join('\n\n') || 'No matches.', refs };
      },
    });

    add({
      name: 'read_file_range',
      description: 'Read a line range (max 300 lines) from a workspace file. Lines are numbered.',
      args: z.object({ path: z.string().min(1).max(1024), start_line: z.number().int().min(1).default(1), end_line: z.number().int().min(1).optional() }),
      run: (ctx, a) => {
        const { text, relPath } = this.readText(ctx, a.path);
        const lines = text.split('\n');
        const start = Math.min(a.start_line, lines.length);
        const end = Math.min(a.end_line ?? start + 199, start + 299, lines.length);
        this.db.prepare('UPDATE files SET explored = 1 WHERE workspace_id = ? AND rel_path = ?').run(ctx.workspaceId, relPath);
        return { output: `${relPath} lines ${start}-${end} of ${lines.length}\n${numberLines(lines.slice(start - 1, end).join('\n'), start)}`, refs: [{ relPath, startLine: start, endLine: end }] };
      },
    });

    add({
      name: 'find_symbol',
      description: 'Find functions, classes, methods and types by name (substring match).',
      args: z.object({ name: z.string().min(1).max(200), limit: z.number().int().min(1).max(50).default(15) }),
      run: (ctx, a) => {
        const rows = this.db.prepare(`SELECT s.name, s.kind, s.start_line, s.end_line, s.parent, f.rel_path FROM symbols s JOIN files f ON f.id = s.file_id
                                      WHERE s.workspace_id = ? AND s.name LIKE ? ORDER BY (s.name = ?) DESC, length(s.name) LIMIT ?`)
          .all(ctx.workspaceId, `%${a.name.replace(/[%_]/g, '')}%`, a.name, a.limit) as Array<{ name: string; kind: string; start_line: number; end_line: number; parent: string | null; rel_path: string }>;
        return {
          output: rows.map((r) => `${r.kind} ${r.parent ? `${r.parent}.` : ''}${r.name} — [[${r.rel_path}:${r.start_line}-${r.end_line}]]`).join('\n') || 'No symbols found.',
          refs: rows.map((r) => ({ relPath: r.rel_path, startLine: r.start_line, endLine: r.end_line })),
        };
      },
    });

    add({
      name: 'get_dependencies',
      description: 'Show statically resolved imports of a file and the files that import it.',
      args: z.object({ path: z.string().min(1).max(1024) }),
      run: (ctx, a) => {
        const relPath = a.path.replace(/\\/g, '/').replace(/^\.\//, '');
        const file = this.db.prepare('SELECT id FROM files WHERE workspace_id = ? AND rel_path = ?').get(ctx.workspaceId, relPath) as { id: number } | undefined;
        if (!file) return { output: `File not indexed: ${relPath}`, refs: [] };
        const imports = this.db.prepare('SELECT specifier, resolved_rel_path FROM imports WHERE file_id = ?').all(file.id) as Array<{ specifier: string; resolved_rel_path: string | null }>;
        const importedBy = this.db.prepare('SELECT DISTINCT f.rel_path FROM imports i JOIN files f ON f.id = i.file_id WHERE i.workspace_id = ? AND i.resolved_rel_path = ?').all(ctx.workspaceId, relPath) as Array<{ rel_path: string }>;
        return {
          output: `Imports (static):\n${imports.map((i) => `  ${i.specifier}${i.resolved_rel_path ? ` -> ${i.resolved_rel_path}` : ' (external/unresolved)'}`).join('\n') || '  none'}\nImported by:\n${importedBy.map((r) => `  ${r.rel_path}`).join('\n') || '  none'}`,
          refs: [{ relPath }],
        };
      },
    });

    add({
      name: 'retrieve_project_context',
      description: 'Retrieve the most relevant passages for a question, packed into a token budget, with citation tags.',
      args: z.object({ query: z.string().min(1).max(500), max_tokens: z.number().int().min(200).max(12000).default(3000) }),
      run: async (ctx, a) => {
        const c = await this.search.context(ctx.workspaceId, a.query, a.max_tokens);
        return { output: c.text || 'No relevant context found.', refs: c.refs };
      },
    });

    add({
      name: 'retrieve_academic_material',
      description: 'Search imported lecture notes, papers and documents (not source code), plus concepts in this workspace.',
      args: z.object({ query: z.string().min(1).max(300), limit: z.number().int().min(1).max(15).default(6) }),
      run: async (ctx, a) => {
        const hits = (await this.search.search(ctx.workspaceId, a.query, 30)).filter((h) => {
          const kind = (this.db.prepare('SELECT kind FROM files WHERE id = ?').get(h.fileId) as { kind: string } | undefined)?.kind;
          return kind === 'document' || kind === 'data';
        }).slice(0, a.limit);
        const concepts = this.db.prepare('SELECT name, summary FROM concepts WHERE workspace_id = ? AND (name LIKE ? OR summary LIKE ?) LIMIT 5').all(ctx.workspaceId, `%${a.query.slice(0, 60)}%`, `%${a.query.slice(0, 60)}%`) as Array<{ name: string; summary: string }>;
        const out = [
          ...hits.map((h) => `[[${h.relPath}${h.page ? `#page=${h.page}` : h.startLine ? `:${h.startLine}-${h.endLine}` : ''}]] ${h.title ?? ''}\n${h.snippet}`),
          ...concepts.map((c) => `Concept: ${c.name} — ${c.summary}`),
        ];
        return { output: out.join('\n\n') || 'No academic material matched.', refs: hits.map((h) => ({ relPath: h.relPath, page: h.page ?? undefined, startLine: h.startLine ?? undefined, endLine: h.endLine ?? undefined })) };
      },
    });

    add({
      name: 'search_project_memory',
      description: 'Search saved explanations, notes and previous findings in this workspace\'s Grimoire.',
      args: z.object({ query: z.string().max(300), limit: z.number().int().min(1).max(20).default(6) }),
      run: (ctx, a) => {
        if (!ctx.agent.memoryPolicy.read) throw new SeanceError('permission_denied', 'This agent is not allowed to read memory.');
        const ms = this.grimoire.search(ctx.workspaceId, a.query, null, a.limit, { externalOnly: ctx.external });
        return {
          output: ms.map((m) => `${m.stale ? '[STALE — source changed] ' : ''}${m.title} (${m.type}, ${m.verification})\n${truncate(m.content, 1200)}`).join('\n\n') || 'No memories found.',
          refs: ms.flatMap((m) => m.sources),
        };
      },
    });

    add({
      name: 'save_learning_note',
      description: 'Save a short learning note to the workspace Grimoire, with optional source references.',
      args: z.object({
        title: z.string().min(1).max(200), content: z.string().min(1).max(8000),
        sources: z.array(z.object({ path: z.string().max(1024), start_line: z.number().int().optional(), end_line: z.number().int().optional() })).max(20).default([]),
      }),
      run: (ctx, a) => {
        if (!ctx.agent.memoryPolicy.write) throw new SeanceError('permission_denied', 'This agent is not allowed to write memory.');
        const m = this.grimoire.save({
          workspaceId: ctx.workspaceId, type: 'semantic', title: a.title, content: a.content, concepts: [], agentId: ctx.agent.id,
          sources: a.sources.map((s) => ({ relPath: s.path, startLine: s.start_line, endLine: s.end_line })),
        });
        return { output: `Saved note ${m.id}`, refs: m.sources };
      },
    });

    add({
      name: 'get_learning_progress',
      description: 'Get the learner\'s concept progress: viewed counts and mastery demonstrated in assessments.',
      args: z.object({}),
      run: (ctx) => {
        const rows = this.db.prepare(`SELECT c.name, c.viewed, (SELECT AVG(a.score) FROM attempts a JOIN questions q ON q.id = a.question_id WHERE q.concept_id = c.id) mastery
                                      FROM concepts c WHERE c.workspace_id = ? ORDER BY c.depth, c.ordinal LIMIT 100`).all(ctx.workspaceId) as Array<{ name: string; viewed: number; mastery: number | null }>;
        return { output: rows.map((r) => `${r.name}: viewed ${r.viewed}x, mastery ${r.mastery == null ? 'not assessed' : `${Math.round(r.mastery * 100)}%`}`).join('\n') || 'No concepts tracked yet.', refs: [] };
      },
    });

    add({
      name: 'verify_source_reference',
      description: 'Check that a cited file and line range exist, and optionally that a quoted snippet appears there.',
      args: z.object({ path: z.string().min(1).max(1024), start_line: z.number().int().min(1).optional(), end_line: z.number().int().min(1).optional(), quote: z.string().max(500).optional() }),
      run: (ctx, a) => {
        try {
          const { text, relPath } = this.readText(ctx, a.path);
          const lines = text.split('\n');
          if (a.start_line && a.start_line > lines.length) return { output: `OUT_OF_RANGE: ${relPath} has ${lines.length} lines`, refs: [] };
          if (a.quote) {
            const range = lines.slice((a.start_line ?? 1) - 1, a.end_line ?? lines.length).join('\n');
            const found = normalise(range).includes(normalise(a.quote));
            return { output: found ? `VERIFIED: quote found in ${relPath}` : `NOT_FOUND: quote not present in the cited range of ${relPath}`, refs: [{ relPath, startLine: a.start_line, endLine: a.end_line }] };
          }
          return { output: `EXISTS: ${relPath} (${lines.length} lines)`, refs: [{ relPath, startLine: a.start_line, endLine: a.end_line }] };
        } catch (e) {
          return { output: `MISSING: ${(e as Error).message}`, refs: [] };
        }
      },
    });

    add({
      name: 'evaluate_math',
      description: 'Evaluate a mathematical expression with a restricted engine (arithmetic, units, matrices, derivative(f, x), simplify(f)). No code execution.',
      args: z.object({ expression: z.string().min(1).max(2000) }),
      run: (_ctx, a) => {
        const r = evaluateMath(a.expression);
        return { output: r.ok ? `${a.expression} = ${r.result}` : `Error: ${r.error}`, refs: [] };
      },
    });
  }

  names(): ToolName[] {
    return [...this.defs.keys()];
  }

  specs(allowed: ToolName[]): ToolSpec[] {
    return allowed.flatMap((n) => {
      const d = this.defs.get(n);
      return d ? [{ name: d.name, description: d.description, parameters: zodToJsonSchema(d.args) }] : [];
    });
  }

  /** Executes a tool after checking the agent's allowlist and validating arguments. Output is size-bounded and secret-redacted. */
  async run(ctx: ToolContext, name: string, rawArgs: unknown): Promise<ToolOutcome> {
    const def = this.defs.get(name as ToolName);
    if (!def) throw new SeanceError('tool_unknown', `Unknown tool: ${name}`);
    if (!ctx.agent.allowedTools.includes(def.name)) throw new SeanceError('permission_denied', `Tool ${name} is not permitted for this agent.`);
    const parsed = def.args.safeParse(rawArgs ?? {});
    if (!parsed.success) throw new SeanceError('tool_args', `Invalid arguments for ${name}: ${parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')}`);
    const res = await def.run(ctx, parsed.data);
    return { output: truncate(redactSecrets(res.output).text, MAX_OUTPUT), refs: res.refs };
  }

  private readText(ctx: ToolContext, path: string): { text: string; relPath: string } {
    if (!ctx.root) throw new SeanceError('no_root', 'This workspace has no files');
    const relPath = path.replace(/\\/g, '/').replace(/^\.\//, '');
    if (isSensitivePath(relPath)) throw new SeanceError('permission_denied', 'Sensitive files cannot be read by agents.');
    const row = this.db.prepare('SELECT id, ext, kind FROM files WHERE workspace_id = ? AND rel_path = ?').get(ctx.workspaceId, relPath) as { id: number; ext: string; kind: string } | undefined;
    if (!row) throw new SeanceError('not_found', `${relPath} is not an indexed file in this workspace`);
    if (row.kind === 'image' || row.kind === 'other') throw new SeanceError('unsupported', `${relPath} has no readable text`);
    const abs = resolveInside(ctx.root, relPath);
    if (EXTRACTED_FORMATS.has(row.ext)) {
      // Binary documents: serve the extracted text, never raw bytes.
      const chunks = this.db.prepare('SELECT text FROM chunks WHERE file_id = ? ORDER BY ordinal').all(row.id) as Array<{ text: string }>;
      return { text: chunks.map((c) => c.text).join('\n\n'), relPath };
    }
    return { text: readFileSync(abs, 'utf8').replace(/\r\n?/g, '\n'), relPath };
  }

  fileHash(workspaceId: string, relPath: string): string | null {
    return (this.db.prepare('SELECT hash FROM files WHERE workspace_id = ? AND rel_path = ?').get(workspaceId, relPath) as { hash: string } | undefined)?.hash ?? null;
  }
}

const EXTRACTED_FORMATS = new Set(['pdf', 'docx', 'docm', 'pptx', 'pptm', 'xlsx', 'xlsm', 'ipynb']);
const normalise = (s: string) => s.replace(/\s+/g, ' ').trim().toLowerCase();

/** Minimal Zod -> JSON Schema conversion for the object/primitive shapes our tools use. */
export function zodToJsonSchema(schema: z.ZodTypeAny): Record<string, unknown> {
  const def = schema._def as { typeName: string; innerType?: z.ZodTypeAny; type?: z.ZodTypeAny; values?: string[]; defaultValue?: () => unknown; checks?: Array<{ kind: string; value: number }> };
  switch (def.typeName) {
    case 'ZodObject': {
      const shape = (schema as z.ZodObject<z.ZodRawShape>).shape;
      const properties: Record<string, unknown> = {};
      const required: string[] = [];
      for (const [k, v] of Object.entries(shape)) {
        properties[k] = zodToJsonSchema(v as z.ZodTypeAny);
        const t = (v as z.ZodTypeAny)._def.typeName;
        if (t !== 'ZodOptional' && t !== 'ZodDefault') required.push(k);
      }
      return { type: 'object', properties, ...(required.length ? { required } : {}), additionalProperties: false };
    }
    case 'ZodString': return { type: 'string' };
    case 'ZodNumber': return { type: (def.checks ?? []).some((c) => c.kind === 'int') ? 'integer' : 'number' };
    case 'ZodBoolean': return { type: 'boolean' };
    case 'ZodArray': return { type: 'array', items: zodToJsonSchema(def.type!) };
    case 'ZodEnum': return { type: 'string', enum: def.values };
    case 'ZodOptional': return zodToJsonSchema(def.innerType!);
    case 'ZodDefault': return { ...zodToJsonSchema(def.innerType!), default: def.defaultValue?.() };
    default: return {};
  }
}

export const hashText = sha256;
