import { clsx } from 'clsx';
import { AnimatePresence, motion } from 'motion/react';
import { Bookmark, ChevronDown, ChevronRight, Eye, FileCode2, FileText, Image as ImageIcon, Pause, PanelLeftClose, PanelLeftOpen, PanelRightClose, PanelRightOpen, Play, RefreshCw, Search, Square, X } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { FileContent, DependencyInfo } from '@shared/ipc';
import type { FileRecord, MemoryRecord, SearchHit } from '@shared/types';
import { CodeView, type Selection } from '../components/CodeView';
import { Markdown } from '../components/Markdown';
import { Badge, Button, Empty, Input, Progress, Tabs } from '../components/ui';
import { AskPanel, type AskRequest } from '../features/ask/AskPanel';
import { call } from '../lib/api';
import { attempt, useApp } from '../stores/app';

interface TreeNode { name: string; path: string; children: Map<string, TreeNode>; file?: FileRecord }

const ACTIONS: Array<{ id: NonNullable<AskRequest['action']>; label: string }> = [
  { id: 'explain', label: 'Explain' }, { id: 'line_by_line', label: 'Line by line' }, { id: 'beginner', label: 'Like a beginner' }, { id: 'advanced', label: 'Advanced' },
  { id: 'why', label: 'Why it exists' }, { id: 'dependencies', label: 'Dependencies' }, { id: 'io', label: 'Inputs & outputs' }, { id: 'example', label: 'Example' },
  { id: 'related', label: 'Related concepts' }, { id: 'practice', label: 'Practice question' },
];

export default function Crypt() {
  const { workspace, openTarget, openSource, index, toast, cryptTabs: tabs, cryptActive: active, setCrypt } = useApp();
  const [files, setFiles] = useState<FileRecord[]>([]);
  const setTabs = (fn: (t: string[]) => string[]) => setCrypt(fn(useApp.getState().cryptTabs), useApp.getState().cryptActive);
  const setActive = (a: string | null) => setCrypt(useApp.getState().cryptTabs, a);
  const [content, setContent] = useState<Record<string, FileContent>>({});
  const [selection, setSelection] = useState<Selection | null>(null);
  const [pending, setPending] = useState<AskRequest | null>(null);
  const [left, setLeft] = useState(270);
  const [right, setRight] = useState(420);
  const [showLeft, setShowLeft] = useState(true);
  const [showRight, setShowRight] = useState(true);
  const [deps, setDeps] = useState<DependencyInfo | null>(null);
  const [cursorLine, setCursorLine] = useState(1);
  const prog = workspace ? index[workspace.id] : undefined;

  const loadFiles = useCallback(async () => { if (workspace) setFiles(await call('files.list', { workspaceId: workspace.id })); }, [workspace]);
  useEffect(() => { void loadFiles(); }, [loadFiles, prog?.state]);
  useEffect(() => {
    const h = () => { void loadFiles(); setContent({}); };
    window.addEventListener('seance:files-changed', h);
    return () => window.removeEventListener('seance:files-changed', h);
  }, [loadFiles]);

  const open = useCallback(async (relPath: string) => {
    if (!workspace) return;
    setTabs((t) => (t.includes(relPath) ? t : [...t, relPath].slice(-8)));
    setActive(relPath);
    setSelection(null);
    setDeps(null);
    if (!content[relPath]) {
      const c = await attempt(() => call('files.read', { workspaceId: workspace.id, relPath }));
      if (c) {
        setContent((s) => ({ ...s, [relPath]: c }));
        setFiles((fs) => fs.map((f) => (f.relPath === relPath ? { ...f, explored: true } : f)));
      }
    }
  }, [workspace, content]);

  useEffect(() => { if (openTarget) void open(openTarget.relPath); }, [openTarget]); // eslint-disable-line react-hooks/exhaustive-deps
  // Content is per-mount; reload the active tab after a remount or a reindex.
  useEffect(() => { if (active && !content[active]) void open(active); }, [active, content]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const h = () => { if (selection && active) setPending({ id: `${Date.now()}`, request: 'Explain the selected code', selection: { relPath: active, ...selection, text: selection.text.slice(0, 60_000) }, action: 'explain' }); else toast('Select some code or text first.'); };
    window.addEventListener('seance:explain-selection', h);
    return () => window.removeEventListener('seance:explain-selection', h);
  }, [selection, active, toast]);

  const ask = (action: NonNullable<AskRequest['action']>) => {
    if (!active || !selection) return;
    const label = ACTIONS.find((a) => a.id === action)?.label ?? 'Explain';
    setPending({ id: `${Date.now()}-${Math.random()}`, request: `${label}: ${active}:${selection.startLine}-${selection.endLine}`, selection: { relPath: active, startLine: selection.startLine, endLine: selection.endLine, text: selection.text.slice(0, 60_000) }, action });
    if (!showRight) setShowRight(true);
  };

  const cur = active ? content[active] : undefined;
  const highlight = openTarget && openTarget.relPath === active && openTarget.line ? { start: openTarget.line, end: openTarget.endLine ?? openTarget.line } : null;

  if (!workspace) return <Empty title="No workspace is open">Return to the Threshold to open a project or import documents.</Empty>;

  return (
    <div className="flex h-full">
      {showLeft && (
        <>
          <aside style={{ width: left }} className="flex shrink-0 flex-col border-r hairline bg-void/50"><Explorer files={files} active={active} onOpen={(p) => void open(p)} /></aside>
          <Resizer onDrag={(dx) => setLeft((w) => Math.max(200, Math.min(520, w + dx)))} />
        </>
      )}
      <section className="flex min-w-0 flex-1 flex-col">
        <div className="flex h-9 shrink-0 items-center border-b hairline bg-void/40">
          <button className="px-2 text-muted hover:text-moon" onClick={() => setShowLeft((v) => !v)} aria-label="Toggle explorer">{showLeft ? <PanelLeftClose size={15} /> : <PanelLeftOpen size={15} />}</button>
          <div className="flex min-w-0 flex-1 overflow-x-auto">
            {tabs.map((t) => (
              <div key={t} className={clsx('group flex h-9 shrink-0 cursor-pointer items-center gap-2 border-r hairline px-3 text-[12px]', t === active ? 'bg-obsidian text-moon shadow-[inset_0_-1px_0_#A779FF]' : 'text-muted hover:text-moon')} onClick={() => void open(t)}>
                {t.split('/').pop()}
                <button aria-label={`Close ${t}`} onClick={(e) => { e.stopPropagation(); setTabs((x) => x.filter((y) => y !== t)); if (active === t) setActive(tabs.filter((y) => y !== t).pop() ?? null); }} className="opacity-0 group-hover:opacity-100"><X size={12} /></button>
              </div>
            ))}
          </div>
          {active && (
            <div className="flex items-center gap-1 px-2">
              <Button size="sm" variant="quiet" title="Show dependencies" onClick={async () => setDeps(deps ? null : await call('files.dependencies', { workspaceId: workspace.id, relPath: active }).catch(() => null))}>Dependencies</Button>
              <Button size="sm" variant="quiet" title="Bookmark this line" onClick={() => void attempt(() => call('files.bookmark', { workspaceId: workspace.id, relPath: active, line: cursorLine, label: `${active.split('/').pop()}:${cursorLine}` }), 'Bookmarked.')}><Bookmark size={13} /></Button>
            </div>
          )}
          <button className="px-2 text-muted hover:text-moon" onClick={() => setShowRight((v) => !v)} aria-label="Toggle conversation">{showRight ? <PanelRightClose size={15} /> : <PanelRightOpen size={15} />}</button>
        </div>
        {prog && (prog.state === 'scanning' || prog.state === 'indexing' || prog.state === 'paused') && <IndexBar />}
        <div className="relative min-h-0 flex-1">
          {!cur && <Empty icon={<Eye size={22} />} title="Choose a file from the explorer">Select code or text, then use the possession actions to explain it, trace dependencies or practise.</Empty>}
          {cur && (
            <div className="flex h-full flex-col">
              {cur.limitation && <div className="shrink-0 border-b hairline bg-[#1c1708] px-4 py-1.5 text-[11.5px] text-warn">{cur.limitation}</div>}
              <div className="relative min-h-0 flex-1">
                {cur.imageDataUrl ? (
                  <div className="flex h-full items-center justify-center p-6"><img src={cur.imageDataUrl} alt={cur.relPath} className="max-h-full max-w-full rounded-lg shadow-rim" /></div>
                ) : cur.text !== null && cur.kind === 'code' ? (
                  <CodeView text={cur.text} language={cur.language} highlight={highlight} onSelection={setSelection} onCursor={setCursorLine} />
                ) : cur.sections.length || cur.text ? (
                  <DocumentView c={cur} highlightPage={openTarget?.relPath === active ? openTarget.page : undefined} highlightLine={highlight?.start} onSelection={setSelection} />
                ) : (
                  <Empty title="Nothing readable here">{cur.limitation ?? 'This file has no extractable text.'}</Empty>
                )}
                <AnimatePresence>
                  {selection && (
                    <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 8 }} className="panel absolute bottom-4 left-1/2 z-20 flex max-w-[92%] -translate-x-1/2 flex-wrap items-center gap-1 px-2 py-1.5 shadow-glow">
                      <span className="px-1.5 font-mono text-[10.5px] text-violet-pale">{selection.startLine === selection.endLine ? `L${selection.startLine}` : `L${selection.startLine}–${selection.endLine}`}</span>
                      {ACTIONS.map((a) => <Button key={a.id} size="sm" variant={a.id === 'explain' ? 'primary' : 'quiet'} onClick={() => ask(a.id)}>{a.label}</Button>)}
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
              <AnimatePresence>{deps && <DependencyDrawer deps={deps} onOpen={(p, line) => openSource({ relPath: p, line })} onClose={() => setDeps(null)} />}</AnimatePresence>
            </div>
          )}
        </div>
      </section>
      {showRight && (
        <>
          <Resizer onDrag={(dx) => setRight((w) => Math.max(320, Math.min(720, w - dx)))} />
          <aside style={{ width: right }} className="flex shrink-0 flex-col border-l hairline bg-void/50">
            <div className="min-h-0 flex-1"><AskPanel pending={pending} onPendingConsumed={() => setPending(null)} compact /></div>
            {active && <RelevantMemory relPath={active} />}
          </aside>
        </>
      )}
    </div>
  );
}

function Resizer({ onDrag }: { onDrag: (dx: number) => void }) {
  const start = useRef<number | null>(null);
  return (
    <div role="separator" aria-orientation="vertical" tabIndex={0} className="w-1 shrink-0 cursor-col-resize bg-transparent hover:bg-violet-deep/40 focus:bg-violet-deep/40"
      onKeyDown={(e) => { if (e.key === 'ArrowLeft') onDrag(-16); if (e.key === 'ArrowRight') onDrag(16); }}
      onPointerDown={(e) => { start.current = e.clientX; (e.target as HTMLElement).setPointerCapture(e.pointerId); }}
      onPointerMove={(e) => { if (start.current !== null) { onDrag(e.clientX - start.current); start.current = e.clientX; } }}
      onPointerUp={() => { start.current = null; }} />
  );
}

function IndexBar() {
  const { workspace, index } = useApp();
  const p = workspace ? index[workspace.id] : undefined;
  if (!p || !workspace) return null;
  const ratio = p.discovered ? p.processed / p.discovered : 0;
  return (
    <div className="flex shrink-0 items-center gap-3 border-b hairline bg-obsidian/80 px-4 py-1.5 text-[11.5px]">
      <span className="h-1.5 w-1.5 animate-breathe rounded-full bg-violet-spectral" />
      <span className="text-violet-pale">{p.stage}</span>
      <Progress value={ratio} className="w-40" />
      <span className="font-mono text-muted">{p.processed}/{p.discovered} · {p.indexed} indexed · {p.unsupported} unsupported · {p.skipped} excluded</span>
      <span className="truncate text-muted/70">{p.currentFile}</span>
      <div className="flex-1" />
      {p.state === 'paused' ? <Button size="sm" variant="quiet" onClick={() => void call('index.resume', { workspaceId: workspace.id })}><Play size={12} /> Resume</Button> : <Button size="sm" variant="quiet" onClick={() => void call('index.pause', { workspaceId: workspace.id })}><Pause size={12} /> Pause</Button>}
      <Button size="sm" variant="quiet" onClick={() => void call('index.cancel', { workspaceId: workspace.id })}><Square size={11} /> Cancel</Button>
    </div>
  );
}

function Explorer({ files, active, onOpen }: { files: FileRecord[]; active: string | null; onOpen: (p: string) => void }) {
  const { workspace, index, openSource } = useApp();
  const [tab, setTab] = useState<'files' | 'search' | 'marks'>('files');
  const [q, setQ] = useState('');
  const [hits, setHits] = useState<SearchHit[]>([]);
  const [marks, setMarks] = useState<Array<{ id: number; relPath: string; line: number | null; label: string }>>([]);
  const [expanded, setExpanded] = useState<Set<string>>(new Set(['']));
  const tree = useMemo(() => buildTree(files), [files]);
  // Small projects open with their top-level folders expanded.
  const autoExpanded = useRef(false);
  useEffect(() => {
    if (autoExpanded.current || !files.length) return;
    autoExpanded.current = true;
    if (files.length <= 400) setExpanded(new Set(['', ...[...tree.children.values()].filter((n) => !n.file).map((n) => n.path)]));
  }, [files, tree]);
  const explored = files.filter((f) => f.explored).length;
  const indexed = files.filter((f) => f.status === 'indexed').length;
  const prog = workspace ? index[workspace.id] : undefined;

  useEffect(() => { if (tab === 'marks' && workspace) void call('files.bookmarks', { workspaceId: workspace.id }).then(setMarks); }, [tab, workspace]);
  useEffect(() => {
    if (!workspace || q.trim().length < 2) { setHits([]); return; }
    const t = setTimeout(() => void call('search.query', { workspaceId: workspace.id, query: q, limit: 30 }).then(setHits).catch(() => setHits([])), 200);
    return () => clearTimeout(t);
  }, [q, workspace]);

  const renderNode = (n: TreeNode, depth: number): React.ReactNode => {
    if (n.file) {
      const f = n.file;
      const Icon = f.kind === 'code' ? FileCode2 : f.kind === 'image' ? ImageIcon : FileText;
      return (
        <button key={n.path} onClick={() => onOpen(f.relPath)} title={f.limitation ?? f.relPath} style={{ paddingLeft: 10 + depth * 12 }}
          className={clsx('flex w-full items-center gap-1.5 py-[3px] pr-2 text-left text-[12.5px]', active === f.relPath ? 'bg-violet-deep/20 text-moon' : 'text-[#c9bdd8] hover:bg-surface')}>
          <Icon size={13} className={f.status === 'indexed' ? 'text-violet/80' : 'text-muted/50'} />
          <span className={clsx('truncate', f.status !== 'indexed' && 'text-muted/60')}>{n.name}</span>
          <span className="flex-1" />
          {f.explored && <span className="h-1 w-1 rounded-full bg-violet-spectral" title="Explored" />}
          {f.status === 'unsupported' && <span className="text-[9px] text-muted">n/a</span>}
          {f.status === 'error' && <span className="text-[9px] text-bad">err</span>}
        </button>
      );
    }
    const open = expanded.has(n.path);
    return (
      <div key={n.path || 'root'}>
        {n.path && (
          <button onClick={() => setExpanded((s) => { const x = new Set(s); if (open) x.delete(n.path); else x.add(n.path); return x; })} style={{ paddingLeft: 4 + depth * 12 }}
            className="flex w-full items-center gap-1 py-[3px] text-left text-[12.5px] text-muted hover:text-moon">
            {open ? <ChevronDown size={12} /> : <ChevronRight size={12} />}{n.name}
          </button>
        )}
        {(open || !n.path) && [...n.children.values()].sort((a, b) => Number(!!a.file) - Number(!!b.file) || a.name.localeCompare(b.name)).map((c) => renderNode(c, n.path ? depth + 1 : depth))}
      </div>
    );
  };

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between border-b hairline px-3 py-2">
        <Tabs value={tab} onChange={setTab} items={[{ id: 'files', label: 'Files' }, { id: 'search', label: <Search size={12} /> }, { id: 'marks', label: <Bookmark size={12} /> }]} />
        <Button size="sm" variant="quiet" title="Reindex changed files" disabled={prog?.state === 'indexing' || prog?.state === 'scanning'} onClick={() => workspace && void call('index.start', { workspaceId: workspace.id, full: false })}><RefreshCw size={12} /></Button>
      </div>
      <div className="min-h-0 flex-1 overflow-auto py-1">
        {tab === 'files' && (files.length ? renderNode(tree, 0) : <Empty title="No files yet">{prog?.state === 'scanning' || prog?.state === 'indexing' ? 'The project is awakening…' : 'Use reindex, or import documents from the Threshold.'}</Empty>)}
        {tab === 'search' && (
          <div className="px-2">
            <Input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search words, symbols, files…" />
            <ul className="mt-2 space-y-1">
              {hits.map((h) => (
                <li key={h.chunkId}>
                  <button onClick={() => openSource({ relPath: h.relPath, line: h.startLine ?? undefined, endLine: h.endLine ?? undefined, page: h.page ?? undefined })} className="w-full rounded-md px-2 py-1.5 text-left hover:bg-surface">
                    <div className="flex items-center gap-1.5 text-[12px] text-violet-pale">{h.relPath}<span className="font-mono text-[10px] text-muted">{h.startLine ? `:${h.startLine}` : h.page ? ` p.${h.page}` : ''}</span><span className="flex-1" />{h.via.map((v) => <span key={v} className="text-[9px] uppercase text-muted">{v}</span>)}</div>
                    <pre className="mt-0.5 line-clamp-3 whitespace-pre-wrap font-mono text-[10.5px] text-muted">{h.snippet}</pre>
                  </button>
                </li>
              ))}
              {q.length > 1 && !hits.length && <li className="px-2 py-4 text-center text-xs text-muted">No matches.</li>}
            </ul>
          </div>
        )}
        {tab === 'marks' && (
          <ul className="px-2">
            {marks.map((m) => (
              <li key={m.id} className="group flex items-center gap-2 rounded-md px-2 py-1.5 hover:bg-surface">
                <button className="flex-1 truncate text-left text-[12.5px]" onClick={() => openSource({ relPath: m.relPath, line: m.line ?? undefined })}>{m.label}</button>
                <button aria-label="Remove bookmark" className="opacity-0 group-hover:opacity-100" onClick={async () => { await call('files.unbookmark', { id: m.id }); setMarks((x) => x.filter((y) => y.id !== m.id)); }}><X size={12} /></button>
              </li>
            ))}
            {!marks.length && <li className="px-2 py-4 text-center text-xs text-muted">No bookmarks.</li>}
          </ul>
        )}
      </div>
      <div className="border-t hairline px-3 py-2 text-[11px] text-muted">
        <div className="flex justify-between"><span>Explored</span><span className="font-mono">{explored}/{indexed}</span></div>
        <Progress value={indexed ? explored / indexed : 0} className="mt-1" />
      </div>
    </div>
  );
}

function buildTree(files: FileRecord[]): TreeNode {
  const root: TreeNode = { name: '', path: '', children: new Map() };
  for (const f of files) {
    if (f.status === 'skipped') continue;
    const parts = f.relPath.split('/');
    let n = root;
    parts.forEach((p, i) => {
      const path = parts.slice(0, i + 1).join('/');
      if (!n.children.has(p)) n.children.set(p, { name: p, path, children: new Map() });
      n = n.children.get(p)!;
      if (i === parts.length - 1) n.file = f;
    });
  }
  return root;
}

function DocumentView({ c, highlightPage, highlightLine, onSelection }: { c: FileContent; highlightPage?: number; highlightLine?: number; onSelection: (s: Selection | null) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!ref.current) return;
    const target = highlightPage ? ref.current.querySelector(`[data-page="${highlightPage}"]`) : highlightLine ? [...ref.current.querySelectorAll<HTMLElement>('[data-line]')].reverse().find((el) => Number(el.dataset.line) <= highlightLine) : null;
    target?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    target?.classList.add('ring-1', 'ring-violet-spectral');
    const t = setTimeout(() => target?.classList.remove('ring-1', 'ring-violet-spectral'), 2200);
    return () => clearTimeout(t);
  }, [highlightPage, highlightLine, c.relPath]);
  const onMouseUp = () => {
    const sel = window.getSelection();
    const text = sel?.toString() ?? '';
    if (!text.trim()) { onSelection(null); return; }
    const host = (sel?.anchorNode?.parentElement)?.closest<HTMLElement>('[data-line],[data-page]');
    const line = Number(host?.dataset.line ?? host?.dataset.page ?? 1) || 1;
    onSelection({ startLine: line, endLine: line + Math.max(0, text.split('\n').length - 1), text });
  };
  const isMd = c.language === 'markdown';
  return (
    <div ref={ref} className="h-full overflow-auto px-10 py-8" onMouseUp={onMouseUp}>
      <div className="mx-auto max-w-3xl space-y-6">
        {isMd && c.text ? c.sections.map((s, i) => (
          <div key={i} data-line={s.startLine ?? undefined} className="rounded-md transition-shadow"><Markdown text={s.text} /></div>
        )) : c.sections.map((s, i) => (
          <article key={i} data-page={s.page ?? undefined} data-line={s.startLine ?? undefined} className="rounded-md transition-shadow">
            {(s.title || s.locator) && <h4 className="script mb-1 text-[15px] text-violet-pale/80">{s.title ?? s.locator}</h4>}
            <div className="manuscript whitespace-pre-wrap">{s.text}</div>
          </article>
        ))}
      </div>
    </div>
  );
}

function DependencyDrawer({ deps, onOpen, onClose }: { deps: DependencyInfo; onOpen: (p: string, line?: number) => void; onClose: () => void }) {
  return (
    <motion.div initial={{ height: 0 }} animate={{ height: 220 }} exit={{ height: 0 }} className="shrink-0 overflow-hidden border-t hairline bg-obsidian">
      <div className="flex h-full gap-4 overflow-auto p-3 text-[12px]">
        <div className="min-w-[200px]">
          <h5 className="rite mb-1 text-[10px] text-violet-pale/80">Imports <Badge tone="ok">static</Badge></h5>
          {deps.imports.map((i) => <div key={i.specifier}>{i.resolved ? <button className="text-violet-pale hover:underline" onClick={() => onOpen(i.resolved!)}>{i.resolved}</button> : <span className="text-muted">{i.specifier} (external)</span>}</div>)}
          {!deps.imports.length && <span className="text-muted">None</span>}
        </div>
        <div className="min-w-[200px]">
          <h5 className="rite mb-1 text-[10px] text-violet-pale/80">Imported by</h5>
          {deps.importedBy.map((p) => <div key={p}><button className="text-violet-pale hover:underline" onClick={() => onOpen(p)}>{p}</button></div>)}
          {!deps.importedBy.length && <span className="text-muted">Nothing imports this file statically</span>}
        </div>
        <div className="min-w-[240px] flex-1">
          <h5 className="rite mb-1 text-[10px] text-violet-pale/80">Symbols</h5>
          <div className="grid grid-cols-2 gap-x-3">
            {deps.symbols.map((s) => <button key={s.id} onClick={() => onOpen(s.relPath, s.startLine)} className="truncate text-left hover:text-violet-pale"><span className="text-muted">{s.kind}</span> {s.parent ? `${s.parent}.` : ''}{s.name} <span className="font-mono text-[10px] text-muted">L{s.startLine}</span></button>)}
          </div>
        </div>
        <button aria-label="Close dependencies" onClick={onClose} className="self-start text-muted hover:text-moon"><X size={14} /></button>
      </div>
    </motion.div>
  );
}

function RelevantMemory({ relPath }: { relPath: string }) {
  const { workspace, go } = useApp();
  const [ms, setMs] = useState<MemoryRecord[]>([]);
  useEffect(() => {
    if (!workspace) return;
    const name = relPath.split('/').pop()!.replace(/\.[^.]+$/, '');
    void call('mem.search', { workspaceId: workspace.id, query: name, type: null, limit: 5 }).then((r) => setMs(r.filter((m) => m.sources.some((s) => s.relPath === relPath) || m.title.includes(name)))).catch(() => setMs([]));
  }, [relPath, workspace]);
  if (!ms.length) return null;
  return (
    <div className="max-h-40 shrink-0 overflow-auto border-t hairline px-3 py-2">
      <div className="rite mb-1 text-[10px] text-violet-pale/70">Remembered about this file</div>
      {ms.map((m) => <button key={m.id} onClick={() => go('grimoire')} className="block w-full truncate text-left text-[12px] text-[#c9bdd8] hover:text-moon">{m.stale && <Badge tone="warn">stale</Badge>} {m.title}</button>)}
    </div>
  );
}
