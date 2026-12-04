import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import type { IpcEventName, IpcEvents } from '@shared/ipc';
import { AcademicService } from './academic/academicService';
import { openDatabase, type DB } from './database/db';
import { WorkspaceWatcher } from './filesystem/watcher';
import { GraphService } from './graph/graphService';
import { HorrorStore } from './horror/store';
import { Indexer } from './indexing/indexer';
import { AgentService } from './intelligence/agents/agentService';
import { UsageLedger } from './intelligence/budgets/ledger';
import { HermesToolServer } from './intelligence/mcp/toolServer';
import { OrchestrationEngine } from './intelligence/orchestration/engine';
import { WorkflowStore } from './intelligence/orchestration/workflows';
import { ProviderService } from './intelligence/providers/providerService';
import { NativeRuntime } from './intelligence/runtimes/native';
import { RuntimeService } from './intelligence/runtimes/runtimeService';
import { ProjectTools } from './intelligence/tools/projectTools';
import { Grimoire } from './memory/grimoire';
import { ParserRegistry } from './parsers/registry';
import { encodeVector, SearchService } from './retrieval/search';
import { DisclosureLog } from './security/disclosure';
import { Vault, type Cipher } from './security/vault';
import { SettingsService } from './settings';
import { WorkspaceService } from './workspaces/workspaceService';

export type Emit = <K extends IpcEventName>(event: K, payload: IpcEvents[K]) => void;

export interface Services {
  db: DB;
  dataDir: string;
  settings: SettingsService;
  vault: Vault;
  workspaces: WorkspaceService;
  parsers: ParserRegistry;
  indexer: Indexer;
  search: SearchService;
  grimoire: Grimoire;
  ledger: UsageLedger;
  disclosures: DisclosureLog;
  providers: ProviderService;
  tools: ProjectTools;
  native: NativeRuntime;
  runtimes: RuntimeService;
  agents: AgentService;
  workflows: WorkflowStore;
  engine: OrchestrationEngine;
  academic: AcademicService;
  graph: GraphService;
  toolServer: HermesToolServer;
  horror: HorrorStore;
  watch(workspaceId: string): void;
  dispose(): Promise<void>;
}

export function createServices(dataDir: string, cipher: Cipher, emit: Emit): Services {
  mkdirSync(dataDir, { recursive: true });
  const db = openDatabase(join(dataDir, 'seance.sqlite'));
  const settings = new SettingsService(db);
  const vault = new Vault(db, cipher);
  const workspaces = new WorkspaceService(db, dataDir);
  const parsers = new ParserRegistry();
  const ledger = new UsageLedger(db);
  const disclosures = new DisclosureLog(db);
  const providers = new ProviderService(db, vault, ledger, disclosures, () => settings.get());

  const embedQuery = async (workspaceId: string, text: string) => {
    const p = providers.embeddingProvider();
    if (!p || !settings.get().indexing.embeddings) return null;
    const has = db.prepare('SELECT 1 FROM embeddings WHERE workspace_id = ? AND model = ? LIMIT 1').get(workspaceId, p.embeddingModel);
    if (!has) return null;
    const [v] = await providers.embed(p.id, p.embeddingModel!, [text], AbortSignal.timeout(15000), { agentId: null, workspaceId, executionId: null, files: [], purpose: 'Query embedding', explicit: true });
    return v ? { model: p.embeddingModel!, vector: v } : null;
  };
  const search = new SearchService(db, embedQuery);
  const fileHash = (workspaceId: string, relPath: string) => (db.prepare('SELECT hash FROM files WHERE workspace_id = ? AND rel_path = ?').get(workspaceId, relPath) as { hash: string } | undefined)?.hash ?? null;
  const grimoire = new Grimoire(db, fileHash);
  const tools = new ProjectTools(db, search, grimoire);
  const native = new NativeRuntime(providers, tools);
  const runtimes = new RuntimeService(db, vault, disclosures, native);
  const agents = new AgentService(db, {
    runtime: (id) => runtimes.list().some((r) => r.id === id),
    provider: (id) => providers.list().some((p) => p.id === id),
  });
  const workflows = new WorkflowStore(db);

  /** Incremental local embeddings for chunks that have none yet (local providers only). */
  const embed = async (workspaceId: string, signal: { stopped: () => boolean }) => {
    const p = providers.embeddingProvider();
    if (!p || !settings.get().indexing.embeddings) return;
    const model = p.embeddingModel!;
    const ins = db.prepare('INSERT OR REPLACE INTO embeddings (chunk_id, workspace_id, model, dim, vector) VALUES (?,?,?,?,?)');
    for (let round = 0; round < 200 && !signal.stopped(); round++) {
      const rows = db.prepare('SELECT c.id, c.text, c.title FROM chunks c LEFT JOIN embeddings e ON e.chunk_id = c.id AND e.model = ? WHERE c.workspace_id = ? AND e.chunk_id IS NULL LIMIT 32').all(model, workspaceId) as Array<{ id: number; text: string; title: string | null }>;
      if (!rows.length) return;
      const vecs = await providers.embed(p.id, model, rows.map((r) => `${r.title ?? ''}\n${r.text}`.slice(0, 6000)), AbortSignal.timeout(120_000), { agentId: null, workspaceId, executionId: null, files: [], purpose: 'Local embeddings for semantic search', explicit: true });
      db.transaction(() => rows.forEach((r, i) => { const v = vecs[i]; if (v) ins.run(r.id, workspaceId, model, v.length, encodeVector(v)); }))();
    }
  };

  const indexer = new Indexer({
    db, parsers,
    getRoot: (id) => workspaces.get(id).rootPath,
    getExclusions: (id) => workspaces.get(id).exclusions,
    getLimits: () => settings.get().indexing,
    onProgress: (p) => emit('index.progress', p),
    onFilesChanged: (workspaceId, relPaths, staleMemories) => emit('files.changed', { workspaceId, relPaths, staleMemories }),
    embed,
  });

  const toolServer = new HermesToolServer(db, tools, vault, disclosures, () => { try { return agents.get('hermes'); } catch { return null; } }, (id) => workspaces.get(id).rootPath);

  const engine = new OrchestrationEngine({
    db, providers, runtimes, agents, tools, search, grimoire,
    settings: () => settings.get(),
    workspace: (id) => workspaces.get(id),
    emit: (e) => emit('exec.event', e),
    loadWorkflow: (id) => workflows.get(id),
    onExternalStep: (workspaceId) => toolServer.grant(workspaceId),
  });
  const academic = new AcademicService(db, providers, search, (id) => agents.get(id));
  const graph = new GraphService(db);

  let watcher: { id: string; w: WorkspaceWatcher } | null = null;
  const watch = (workspaceId: string) => {
    const ws = workspaces.get(workspaceId);
    if (watcher?.id === workspaceId) return;
    void watcher?.w.stop();
    watcher = null;
    if (!ws.rootPath) return;
    const w = new WorkspaceWatcher(ws.rootPath, ws.exclusions, (relPaths) => {
      void indexer.indexPaths(workspaceId, relPaths).then(({ changed, stale }) => {
        if (changed.length) emit('files.changed', { workspaceId, relPaths: changed, staleMemories: stale });
      });
    });
    w.start();
    watcher = { id: workspaceId, w };
  };

  if (settings.get().hermesToolServer.enabled) void toolServer.start(settings.get().hermesToolServer.port).catch(() => undefined);

  return {
    db, dataDir, settings, vault, workspaces, parsers, indexer, search, grimoire, ledger, disclosures, providers, tools, native, runtimes, agents, workflows,
    engine, academic, graph, toolServer, watch, horror: new HorrorStore(db),
    async dispose() {
      await watcher?.w.stop();
      await toolServer.stop();
      db.close();
    },
  };
}
