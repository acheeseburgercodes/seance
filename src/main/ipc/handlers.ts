import { readFileSync, statSync } from 'node:fs';
import { app, BrowserWindow, dialog, ipcMain, type IpcMainInvokeEvent } from 'electron';
import { IPC_INVOKE, ipcInputs, type FileContent, type IpcChannel, type IpcOutputs, type IpcResult } from '@shared/ipc';
import type { AgentConfig } from '@shared/types';
import { evaluateMath } from '../academic/math';
import { json } from '../database/db';
import { HERMES_AGENT } from '../intelligence/agents/coven';
import { validateWorkflow } from '../intelligence/orchestration/workflows';
import { recommendModels } from '../intelligence/providers/catalog';
import { detectHardware } from '../intelligence/providers/hardware';
import { ollamaStatus, pullModel } from '../intelligence/providers/ollama';
import { IMAGE_EXT } from '../parsers/documents';
import { resolveInside } from '../security/pathGuard';
import { isSensitivePath } from '../security/sensitive';
import type { Emit, Services } from '../services';
import { SeanceError } from '../util';

type Handler<C extends IpcChannel> = (input: never, e?: IpcMainInvokeEvent) => Promise<IpcOutputs[C]> | IpcOutputs[C];
type Handlers = { [C in IpcChannel]: Handler<C> };

export function registerIpc(s: Services, emit: Emit, isTrustedSender: (e: IpcMainInvokeEvent) => boolean, demoDataPath: string | null): void {
  const pulls = new Map<string, AbortController>();
  const win = () => BrowserWindow.getFocusedWindow() ?? BrowserWindow.getAllWindows()[0];

  const h = {
    'app.info': () => ({ version: app.getVersion(), electron: process.versions.electron, platform: `${process.platform} ${process.arch}`, userData: s.dataDir, demoDataPath }),
    'app.hardware': () => detectHardware(),
    'settings.get': () => s.settings.get(),
    'settings.update': async (i: Parameters<typeof s.settings.update>[0]) => {
      const before = s.settings.get().hermesToolServer;
      const next = s.settings.update(i);
      if (next.hermesToolServer.enabled !== before.enabled || next.hermesToolServer.port !== before.port) {
        await s.toolServer.stop();
        if (next.hermesToolServer.enabled) await s.toolServer.start(next.hermesToolServer.port);
      }
      return next;
    },

    'ws.list': () => s.workspaces.list(),
    'ws.create': (i: Parameters<typeof s.workspaces.create>[0]) => {
      const ws = s.workspaces.create(i);
      if (ws.rootPath && ws.type !== 'concept') s.indexer.start(ws.id);
      return ws;
    },
    'ws.update': (i: { id: string; name?: string; icon?: string; description?: string; exclusions?: string[] }) => s.workspaces.update(i.id, i),
    'ws.delete': (i: { id: string }) => { s.workspaces.delete(i.id); return { ok: true as const }; },
    'ws.open': (i: { id: string }) => {
      s.workspaces.markOpened(i.id);
      s.watch(i.id);
      return s.workspaces.get(i.id);
    },
    'ws.pickFolder': async () => {
      const w = win();
      const r = w ? await dialog.showOpenDialog(w, { properties: ['openDirectory'] }) : await dialog.showOpenDialog({ properties: ['openDirectory'] });
      return r.canceled ? null : r.filePaths[0] ?? null;
    },
    'ws.pickFiles': async () => {
      const opts = { properties: ['openFile', 'multiSelections'] as Array<'openFile' | 'multiSelections'>, filters: [{ name: 'Documents', extensions: ['pdf', 'docx', 'pptx', 'xlsx', 'csv', 'md', 'txt', 'ipynb', 'json', 'png', 'jpg', 'jpeg'] }, { name: 'All files', extensions: ['*'] }] };
      const w = win();
      const r = w ? await dialog.showOpenDialog(w, opts) : await dialog.showOpenDialog(opts);
      return r.canceled ? [] : r.filePaths;
    },
    'ws.importFiles': (i: { workspaceId: string; paths: string[] }) => {
      const res = s.workspaces.importFiles(i.workspaceId, i.paths);
      if (res.imported) s.indexer.start(i.workspaceId);
      return res;
    },
    'ws.saveState': (i: { workspaceId: string; state: Parameters<typeof s.workspaces.saveState>[1] }) => { s.workspaces.saveState(i.workspaceId, i.state); return { ok: true as const }; },

    'files.list': (i: { workspaceId: string }) => (s.db.prepare(`SELECT f.*, (SELECT COUNT(*) FROM symbols WHERE file_id = f.id) sc, (SELECT COUNT(*) FROM chunks WHERE file_id = f.id) cc FROM files f WHERE workspace_id = ? ORDER BY rel_path`).all(i.workspaceId) as Array<Record<string, unknown>>)
      .map((r) => ({ id: r.id as number, workspaceId: r.workspace_id as string, relPath: r.rel_path as string, ext: r.ext as string, kind: r.kind as never, language: r.language as string | null, size: r.size as number, mtime: r.mtime as number, hash: r.hash as string | null, status: r.status as never, limitation: r.limitation as string | null, indexedAt: r.indexed_at as number | null, symbolCount: r.sc as number, chunkCount: r.cc as number, explored: !!r.explored })),
    'files.read': (i: { workspaceId: string; relPath: string }) => readFileContent(s, i.workspaceId, i.relPath),
    'files.symbols': (i: { workspaceId: string; relPath?: string; query?: string }) => {
      const rows = s.db.prepare(`SELECT s.*, f.rel_path FROM symbols s JOIN files f ON f.id = s.file_id WHERE s.workspace_id = ? ${i.relPath ? 'AND f.rel_path = ?' : ''} ${i.query ? 'AND s.name LIKE ?' : ''} ORDER BY f.rel_path, s.start_line LIMIT 2000`)
        .all(...[i.workspaceId, ...(i.relPath ? [i.relPath] : []), ...(i.query ? [`%${i.query.replace(/[%_]/g, '')}%`] : [])]) as Array<Record<string, unknown>>;
      return rows.map((r) => ({ id: r.id as number, fileId: r.file_id as number, relPath: r.rel_path as string, name: r.name as string, kind: r.kind as string, startLine: r.start_line as number, endLine: r.end_line as number, parent: r.parent as string | null, exported: !!r.exported }));
    },
    'files.dependencies': (i: { workspaceId: string; relPath: string }) => {
      const f = s.db.prepare('SELECT id FROM files WHERE workspace_id = ? AND rel_path = ?').get(i.workspaceId, i.relPath) as { id: number } | undefined;
      if (!f) throw new SeanceError('not_found', 'File not indexed');
      const imports = (s.db.prepare('SELECT specifier, resolved_rel_path FROM imports WHERE file_id = ?').all(f.id) as Array<{ specifier: string; resolved_rel_path: string | null }>).map((r) => ({ specifier: r.specifier, resolved: r.resolved_rel_path }));
      const importedBy = (s.db.prepare('SELECT DISTINCT f.rel_path FROM imports i JOIN files f ON f.id = i.file_id WHERE i.workspace_id = ? AND i.resolved_rel_path = ?').all(i.workspaceId, i.relPath) as Array<{ rel_path: string }>).map((r) => r.rel_path);
      const symbols = h['files.symbols']({ workspaceId: i.workspaceId, relPath: i.relPath } as never) as IpcOutputs['files.symbols'];
      return { imports, importedBy, symbols };
    },
    'files.bookmarks': (i: { workspaceId: string }) => (s.db.prepare('SELECT id, rel_path, line, label FROM bookmarks WHERE workspace_id = ? ORDER BY created_at DESC').all(i.workspaceId) as Array<{ id: number; rel_path: string; line: number | null; label: string }>).map((r) => ({ id: r.id, relPath: r.rel_path, line: r.line, label: r.label })),
    'files.bookmark': (i: { workspaceId: string; relPath: string; line: number | null; label: string }) => ({ id: Number(s.db.prepare('INSERT INTO bookmarks (workspace_id, rel_path, line, label, created_at) VALUES (?,?,?,?,?)').run(i.workspaceId, i.relPath, i.line, i.label, Date.now()).lastInsertRowid) }),
    'files.unbookmark': (i: { id: number }) => { s.db.prepare('DELETE FROM bookmarks WHERE id = ?').run(i.id); return { ok: true as const }; },

    'index.start': (i: { workspaceId: string; full: boolean }) => s.indexer.start(i.workspaceId, i.full),
    'index.pause': (i: { workspaceId: string }) => s.indexer.pause(i.workspaceId),
    'index.resume': (i: { workspaceId: string }) => s.indexer.resume(i.workspaceId),
    'index.cancel': (i: { workspaceId: string }) => s.indexer.cancel(i.workspaceId),
    'index.status': (i: { workspaceId: string }) => s.indexer.status(i.workspaceId),

    'search.query': (i: { workspaceId: string; query: string; limit: number }) => s.search.search(i.workspaceId, i.query, i.limit),

    'providers.list': () => s.providers.list(),
    'providers.save': (i: Parameters<typeof s.providers.save>[0]) => {
      const p = s.providers.save(i);
      // First working provider: give it to model-backed agents that have none.
      if (!s.agents.list().some((a) => a.providerId)) s.agents.assignDefaultProvider(p.id, null);
      return p;
    },
    'providers.delete': (i: { id: string }) => {
      for (const a of s.agents.list()) if (a.providerId === i.id) s.agents.save({ ...a, providerId: null, modelId: null });
      s.providers.delete(i.id);
      return { ok: true as const };
    },
    'providers.test': (i: { id: string }) => s.providers.test(i.id),
    'providers.models': (i: { id: string }) => s.providers.models(i.id),
    'providers.detectLocal': () => s.providers.detectLocal(),

    'ollama.status': () => ollamaStatus(s.providers.list().find((p) => p.type === 'ollama')?.baseUrl),
    'ollama.pull': (i: { model: string }) => {
      if (pulls.has(i.model)) return { started: true as const };
      const c = new AbortController();
      pulls.set(i.model, c);
      const base = s.providers.list().find((p) => p.type === 'ollama')?.baseUrl ?? 'http://127.0.0.1:11434';
      void pullModel(base, i.model, c.signal, (p) => emit('ollama.pull', p))
        .catch((e: Error) => emit('ollama.pull', { model: i.model, status: c.signal.aborted ? 'cancelled' : 'error', completed: null, total: null, done: true, error: c.signal.aborted ? undefined : e.message }))
        .finally(() => pulls.delete(i.model));
      return { started: true as const };
    },
    'ollama.cancelPull': (i: { model: string }) => { pulls.get(i.model)?.abort(); return { ok: true as const }; },
    'ollama.recommendations': async () => { const hardware = await detectHardware(); return { hardware, recommendations: recommendModels(hardware) }; },

    'runtimes.list': () => s.runtimes.list(),
    'runtimes.save': (i: Parameters<typeof s.runtimes.save>[0]) => {
      const r = s.runtimes.save(i);
      if (r.type === 'hermes' && !s.agents.list().some((a) => a.id === 'hermes')) s.agents.save(HERMES_AGENT(r.id));
      return r;
    },
    'runtimes.delete': (i: { id: string }) => {
      for (const a of s.agents.list()) if (a.runtimeId === i.id) s.agents.save({ ...a, runtimeId: 'native', enabled: a.id === 'hermes' ? false : a.enabled });
      s.runtimes.delete(i.id);
      return { ok: true as const };
    },
    'runtimes.test': (i: { id: string }) => s.runtimes.test(i.id),
    'runtimes.toolServerInfo': () => s.toolServer.info(),

    'agents.list': () => s.agents.list(),
    'agents.save': (i: AgentConfig) => s.agents.save(i),
    'agents.delete': (i: { id: string }) => { s.agents.delete(i.id); return { ok: true as const }; },
    'agents.duplicate': (i: { id: string }) => s.agents.duplicate(i.id),
    'agents.test': async (i: { agentId: string; prompt: string }) => {
      const a = s.agents.get(i.agentId);
      const t0 = Date.now();
      if (a.deterministic) return { ok: true, output: `${a.name} is deterministic and needs no model. It is ready.`, latencyMs: 0, tokens: 0, error: null };
      try {
        if (a.runtimeId !== 'native') {
          const hlt = await s.runtimes.get(a.runtimeId).health();
          return { ok: hlt.ok, output: hlt.message, latencyMs: Date.now() - t0, tokens: null, error: hlt.ok ? null : hlt.message };
        }
        if (!a.providerId) throw new SeanceError('no_provider', 'No model provider assigned.');
        const r = await s.providers.complete(a.providerId, { model: a.modelId, maxTokens: 300, temperature: a.temperature, signal: AbortSignal.timeout(a.budget.timeoutMs), messages: [{ role: 'system', content: `You are ${a.name}, ${a.title}. ${a.instructions}` }, { role: 'user', content: i.prompt }] },
          { agentId: a.id, workspaceId: null, executionId: null, files: [], purpose: 'Agent test (prompt only, no workspace content)', explicit: true });
        return { ok: true, output: r.text, latencyMs: r.latencyMs, tokens: r.usage.input + r.usage.output, error: null };
      } catch (e) {
        return { ok: false, output: '', latencyMs: Date.now() - t0, tokens: null, error: (e as Error).message };
      }
    },
    'agents.export': async (i: { ids: string[] }) => {
      const w = win();
      const r = w ? await dialog.showSaveDialog(w, { defaultPath: 'seance-agents.json', filters: [{ name: 'JSON', extensions: ['json'] }] }) : await dialog.showSaveDialog({ defaultPath: 'seance-agents.json' });
      if (r.canceled || !r.filePath) return { path: null };
      s.agents.exportTo(i.ids, r.filePath);
      return { path: r.filePath };
    },
    'agents.import': async () => {
      const w = win();
      const r = w ? await dialog.showOpenDialog(w, { properties: ['openFile'], filters: [{ name: 'JSON', extensions: ['json'] }] }) : await dialog.showOpenDialog({ properties: ['openFile'] });
      if (r.canceled || !r.filePaths[0]) return { imported: 0, errors: [] };
      return s.agents.importFrom(r.filePaths[0]);
    },
    'agents.resetBuiltins': () => s.agents.resetBuiltins(),

    'exec.ask': (i: Parameters<typeof s.engine.ask>[0]) => s.engine.ask(i),
    'exec.cancel': (i: { id: string }) => ({ ok: s.engine.cancel(i.id) }),
    'exec.approve': (i: { id: string; stepId: string; approved: boolean }) => ({ ok: s.engine.approve(i.id, i.stepId, i.approved) }),
    'exec.get': (i: { id: string }) => s.engine.get(i.id),
    'exec.list': (i: { workspaceId: string }) => s.engine.list(i.workspaceId),
    'exec.events': (i: { id: string }) => s.engine.events(i.id),

    'conv.list': (i: { workspaceId: string }) => (s.db.prepare('SELECT * FROM conversations WHERE workspace_id = ? ORDER BY updated_at DESC LIMIT 200').all(i.workspaceId) as Array<Record<string, unknown>>)
      .map((r) => ({ id: r.id as string, workspaceId: r.workspace_id as string, title: r.title as string, mode: r.mode as never, agentIds: json<string[]>(r.agent_ids as string, []), memoryEnabled: !!r.memory_enabled, createdAt: r.created_at as number, updatedAt: r.updated_at as number })),
    'conv.messages': (i: { id: string }) => (s.db.prepare('SELECT * FROM messages WHERE conversation_id = ? ORDER BY created_at').all(i.id) as Array<Record<string, unknown>>)
      .map((r) => ({ id: r.id as string, conversationId: r.conversation_id as string, role: r.role as never, agentId: r.agent_id as string | null, content: r.content as string, citations: json(r.citations as string, []), executionId: r.execution_id as string | null, createdAt: r.created_at as number })),
    'conv.delete': (i: { id: string }) => { s.db.prepare('DELETE FROM conversations WHERE id = ?').run(i.id); return { ok: true as const }; },
    'conv.rename': (i: { id: string; title: string }) => { s.db.prepare('UPDATE conversations SET title = ? WHERE id = ?').run(i.title, i.id); return { ok: true as const }; },

    'mem.search': (i: { workspaceId: string; query: string; type: never; limit: number }) => s.grimoire.search(i.workspaceId, i.query, i.type, i.limit),
    'mem.save': (i: { workspaceId: string; type: never; title: string; content: string; sources: never[]; concepts: string[]; agentId: string | null; executionId: string | null }) => {
      let provenance = null;
      if (i.executionId) {
        const u = s.db.prepare('SELECT provider_id, model FROM usage WHERE execution_id = ? ORDER BY ts DESC LIMIT 1').get(i.executionId) as { provider_id: string; model: string } | undefined;
        if (u) provenance = { providerId: u.provider_id, model: u.model };
      }
      const verified = i.sources.length ? 'partially_verified' : 'unverified';
      return s.grimoire.save({ ...i, provenance, verification: verified });
    },
    'mem.update': (i: { id: string; title?: string; content?: string; pinned?: boolean; shareExternal?: boolean }) => s.grimoire.update(i.id, i),
    'mem.delete': (i: { id: string }) => { s.grimoire.delete(i.id); return { ok: true as const }; },
    'mem.export': async (i: { workspaceId: string }) => {
      const ws = s.workspaces.get(i.workspaceId);
      const w = win();
      const name = `${ws.name.replace(/[^\w-]+/g, '_')}-knowledge.json`;
      const r = w ? await dialog.showSaveDialog(w, { defaultPath: name, filters: [{ name: 'JSON', extensions: ['json'] }] }) : await dialog.showSaveDialog({ defaultPath: name });
      if (r.canceled || !r.filePath) return { path: null };
      s.grimoire.exportTo(i.workspaceId, r.filePath, {
        workspace: { name: ws.name, type: ws.type, description: ws.description, topic: ws.topic },
        concepts: s.academic.list(i.workspaceId), flashcards: s.academic.cards(i.workspaceId),
        conversations: (s.db.prepare('SELECT id, title, mode, created_at FROM conversations WHERE workspace_id = ?').all(i.workspaceId) as Array<{ id: string; title: string; mode: string; created_at: number }>)
          .map((c) => ({ ...c, messages: s.db.prepare('SELECT role, agent_id, content, citations, created_at FROM messages WHERE conversation_id = ? ORDER BY created_at').all(c.id) })),
      });
      return { path: r.filePath };
    },
    'mem.reset': (i: { workspaceId: string }) => {
      s.grimoire.reset(i.workspaceId);
      s.db.prepare('DELETE FROM conversations WHERE workspace_id = ?').run(i.workspaceId);
      s.db.prepare('UPDATE workspaces SET state = NULL WHERE id = ?').run(i.workspaceId);
      return { ok: true as const };
    },

    'concepts.list': (i: { workspaceId: string }) => s.academic.list(i.workspaceId),
    'concepts.generate': (i: { workspaceId: string; topic: string; level: never }) => s.academic.generate(i.workspaceId, i.topic, i.level),
    'concepts.add': (i: { workspaceId: string; name: string; summary: string; parentId: string | null }) => s.academic.add(i.workspaceId, i.name, i.summary, i.parentId),
    'concepts.viewed': (i: { id: string }) => { s.academic.viewed(i.id); return { ok: true as const }; },
    'concepts.next': (i: { workspaceId: string }) => s.academic.next(i.workspaceId),

    'assess.generate': (i: Parameters<typeof s.academic.generateAssessment>[0]) => s.academic.generateAssessment(i),
    'assess.list': (i: { workspaceId: string }) => s.academic.listAssessments(i.workspaceId),
    'assess.questions': (i: { id: string }) => s.academic.questions(i.id),
    'assess.answer': (i: { questionId: string; answer: string }) => s.academic.answer(i.questionId, i.answer),
    'assess.hint': (i: { id: string }) => ({ hint: s.academic.hint(i.id) }),
    'assess.mastery': (i: { workspaceId: string }) => s.academic.mastery(i.workspaceId),
    'cards.list': (i: { workspaceId: string }) => s.academic.cards(i.workspaceId),
    'cards.generate': (i: { workspaceId: string; conceptId: string | null; topic: string | null; count: number }) => s.academic.generateCards(i.workspaceId, i.conceptId, i.topic, i.count),
    'cards.review': (i: { id: string; grade: 'again' | 'hard' | 'good' | 'easy' }) => s.academic.review(i.id, i.grade),

    'graph.soulMap': (i: { workspaceId: string; include: string[] }) => s.graph.soulMap(i.workspaceId, i.include),
    'graph.ghosts': (i: { workspaceId: string }) => s.graph.ghosts(i.workspaceId),

    'res.report': async (i: { workspaceId: string }) => {
      const ws = s.workspaces.get(i.workspaceId);
      return s.graph.resurrection(ws.id, ws.rootPath, ws.lastOpenedAt, s.workspaces.loadState(ws.id));
    },
    'usage.summary': () => s.ledger.summary(new Map(s.providers.list().map((p) => [p.id, p.name]))),
    'privacy.disclosures': (i: { workspaceId: string | null; limit: number }) => s.disclosures.list(i.workspaceId, i.limit),

    'wf.list': () => s.workflows.list(),
    'wf.save': (i: Parameters<typeof s.workflows.save>[0]) => s.workflows.save(i),
    'wf.delete': (i: { id: string }) => { s.workflows.delete(i.id); return { ok: true as const }; },
    'wf.validate': (i: Parameters<typeof s.workflows.save>[0]) => validateWorkflow(i, s.agents.list(), (a) => s.engine.usable(a)),

    'math.evaluate': (i: { expression: string }) => evaluateMath(i.expression),

    'horror.get': () => s.horror.get(),
    'horror.prefs': (i: Parameters<typeof s.horror.setPrefs>[0]) => s.horror.setPrefs(i),
    'horror.solve': (i: { id: string; answer: string }) => s.horror.solve(i.id, i.answer),
    'horror.scareShown': (i: { id: 'reflection' | 'corridor' | 'static' | 'knock' }) => s.horror.scareShown(i.id),
    'horror.ending': (i: { ending: 'rest' | 'stay' }) => s.horror.setEnding(i.ending),
    'horror.reset': () => s.horror.reset(),
  } as unknown as Handlers;

  ipcMain.handle(IPC_INVOKE, async (e, channel: unknown, payload: unknown): Promise<IpcResult<unknown>> => {
    if (!isTrustedSender(e)) return { ok: false, error: { code: 'forbidden', message: 'Untrusted sender' } };
    if (typeof channel !== 'string' || !(channel in ipcInputs)) return { ok: false, error: { code: 'unknown_channel', message: 'Unknown channel' } };
    const c = channel as IpcChannel;
    const parsed = ipcInputs[c].safeParse(payload);
    if (!parsed.success) return { ok: false, error: { code: 'invalid_input', message: parsed.error.issues.slice(0, 3).map((i) => `${i.path.join('.') || 'input'}: ${i.message}`).join('; ') } };
    try {
      const data = await (h[c] as (i: unknown, ev: IpcMainInvokeEvent) => unknown)(parsed.data, e);
      return { ok: true, data };
    } catch (err) {
      const se = err as SeanceError;
      return { ok: false, error: { code: se.code ?? 'error', message: se.message ?? String(err) } };
    }
  });
}

function readFileContent(s: Services, workspaceId: string, relPath: string): FileContent {
  const ws = s.workspaces.get(workspaceId);
  if (!ws.rootPath) throw new SeanceError('no_root', 'Workspace has no files');
  if (isSensitivePath(relPath)) throw new SeanceError('permission_denied', 'Sensitive files are not opened by SÉANCE.');
  const f = s.db.prepare('SELECT id, ext, kind, language, limitation, hash FROM files WHERE workspace_id = ? AND rel_path = ?').get(workspaceId, relPath) as { id: number; ext: string; kind: FileContent['kind']; language: string | null; limitation: string | null; hash: string | null } | undefined;
  if (!f) throw new SeanceError('not_found', 'File is not indexed in this workspace');
  const abs = resolveInside(ws.rootPath, relPath);
  s.db.prepare('UPDATE files SET explored = 1 WHERE id = ?').run(f.id);
  const base: FileContent = { relPath, kind: f.kind, language: f.language, text: null, sections: [], limitation: f.limitation, imageDataUrl: null, truncated: false, hash: f.hash };
  if (IMAGE_EXT.includes(f.ext)) {
    const size = statSync(abs).size;
    if (size > 10 * 1024 * 1024) return { ...base, limitation: 'Image larger than 10 MB; preview disabled.' };
    const mime = f.ext === 'svg' ? 'image/svg+xml' : f.ext === 'jpg' ? 'image/jpeg' : `image/${f.ext}`;
    return { ...base, imageDataUrl: `data:${mime};base64,${readFileSync(abs).toString('base64')}` };
  }
  const extracted = ['pdf', 'docx', 'docm', 'pptx', 'pptm', 'xlsx', 'xlsm', 'ipynb', 'csv', 'tsv'].includes(f.ext);
  if (extracted || f.kind === 'document') {
    const sections = (s.db.prepare('SELECT title, text, page, locator, start_line FROM chunks WHERE file_id = ? ORDER BY ordinal').all(f.id) as Array<{ title: string | null; text: string; page: number | null; locator: string | null; start_line: number | null }>)
      .map((c) => ({ title: c.title, text: c.text, page: c.page, locator: c.locator, startLine: c.start_line }));
    if (extracted) return { ...base, sections };
    const text = readFileSync(abs, 'utf8');
    return { ...base, sections, text: text.length > 2_000_000 ? text.slice(0, 2_000_000) : text, truncated: text.length > 2_000_000 };
  }
  if (f.kind === 'other') return base;
  const text = readFileSync(abs, 'utf8').replace(/\r\n?/g, '\n');
  return { ...base, text: text.length > 2_000_000 ? text.slice(0, 2_000_000) : text, truncated: text.length > 2_000_000 };
}
