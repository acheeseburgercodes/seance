import { Background, Controls, MiniMap, ReactFlow, type Edge, type Node, type NodeMouseHandler } from '@xyflow/react';
import { Ghost, RefreshCw } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { GhostFinding, GraphEdge, GraphNode } from '@shared/types';
import { Badge, Button, Empty, Input, Toggle } from '../components/ui';
import LayoutWorker from '../features/soulmap/layout.worker?worker';
import { call } from '../lib/api';
import { useApp } from '../stores/app';

type Include = 'files' | 'symbols' | 'concepts' | 'notes' | 'directories';
const COLORS: Record<GraphNode['type'], string> = { file: '#9d8cf2', symbol: '#8f80e8', module: '#b4a5ff', concept: '#d9d2ff', note: '#E6C26E', directory: '#5c5c66' };

export default function SoulMap() {
  const { workspace, openSource, go, setConcept, index } = useApp();
  const [include, setInclude] = useState<Include[]>(['files', 'concepts', 'notes']);
  const [graph, setGraph] = useState<{ nodes: GraphNode[]; edges: GraphEdge[]; truncated: boolean }>({ nodes: [], edges: [], truncated: false });
  const [pos, setPos] = useState<Record<string, { x: number; y: number }>>({});
  const [q, setQ] = useState('');
  const [verifiedOnly, setVerifiedOnly] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const [ghosts, setGhosts] = useState<GhostFinding[] | null>(null);
  const [layoutRound, setLayoutRound] = useState(0);
  const worker = useRef<Worker | null>(null);
  const prog = workspace ? index[workspace.id] : undefined;

  const load = useCallback(async () => {
    if (!workspace) return;
    const g = await call('graph.soulMap', { workspaceId: workspace.id, include });
    setGraph(g);
  }, [workspace, include]);
  useEffect(() => { void load(); }, [load]);
  // Nodes appear as the project awakens: refresh while indexing (throttled by progress events).
  const lastRefresh = useRef(0);
  useEffect(() => {
    if (prog && (prog.state === 'indexing' || prog.state === 'done') && Date.now() - lastRefresh.current > 2500) { lastRefresh.current = Date.now(); void load(); }
  }, [prog?.processed, prog?.state]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    worker.current?.terminate();
    if (!graph.nodes.length) return;
    const w = new LayoutWorker();
    worker.current = w;
    w.onmessage = (e: MessageEvent<Record<string, { x: number; y: number }>>) => {
      const first = Object.keys(pos).length === 0;
      setPos(e.data);
      if (first) setLayoutRound((n) => n + 1); // re-mount once so fitView frames the real layout
    };
    w.postMessage({ nodes: graph.nodes.map((n) => ({ id: n.id, group: n.group, type: n.type })), edges: graph.edges.map((e) => ({ source: e.source, target: e.target })), prev: pos });
    return () => w.terminate();
  }, [graph]); // eslint-disable-line react-hooks/exhaustive-deps

  const neighbours = useMemo(() => {
    if (!selected) return null;
    const s = new Set([selected]);
    for (const e of graph.edges) { if (e.source === selected) s.add(e.target); if (e.target === selected) s.add(e.source); }
    return s;
  }, [selected, graph.edges]);

  const match = q.trim().toLowerCase();
  const nodes: Node[] = useMemo(() => graph.nodes.map((n) => {
    const p = pos[n.id] ?? { x: 0, y: 0 };
    const dim = (neighbours && !neighbours.has(n.id)) || (match && !n.label.toLowerCase().includes(match) && !n.ref?.relPath.toLowerCase().includes(match));
    const color = COLORS[n.type];
    const explored = n.meta?.explored;
    const stale = n.meta?.stale;
    return {
      id: n.id, position: p, data: { label: n.label },
      style: {
        background: n.type === 'concept' ? '#1a1a1e' : '#111113', color: '#ececef', border: `1px solid ${stale ? '#E6C26E' : selected === n.id ? '#d9d2ff' : color}`,
        borderRadius: n.type === 'concept' ? 999 : 6, fontSize: n.type === 'directory' ? 10 : 11, padding: '3px 8px', width: 'auto', maxWidth: 180, opacity: dim ? 0.15 : 1,
        boxShadow: selected === n.id ? `0 0 18px -2px ${color}` : explored ? `0 0 8px -4px ${color}` : 'none', transition: 'opacity 240ms, box-shadow 240ms, transform 600ms',
      },
    };
  }), [graph.nodes, pos, neighbours, match, selected]);

  const edges: Edge[] = useMemo(() => graph.edges.filter((e) => !verifiedOnly || e.verified).map((e) => ({
    id: e.id, source: e.source, target: e.target, type: 'straight', className: e.verified ? '' : 'inferred', animated: !!selected && (e.source === selected || e.target === selected),
    style: { stroke: e.kind === 'prerequisite' ? '#c3b8ff' : e.kind === 'references' ? '#E6C26E' : e.kind === 'contains' ? '#26262b' : '#3b3466', strokeOpacity: neighbours && !(neighbours.has(e.source) && neighbours.has(e.target)) ? 0.08 : 0.8 },
  })), [graph.edges, verifiedOnly, selected, neighbours]);

  const onClick: NodeMouseHandler = (_e, n) => setSelected(n.id === selected ? null : n.id);
  const onDouble: NodeMouseHandler = (_e, n) => {
    const g = graph.nodes.find((x) => x.id === n.id);
    if (!g) return;
    if (g.ref) openSource({ relPath: g.ref.relPath, line: g.ref.startLine, endLine: g.ref.endLine });
    else if (g.type === 'concept') { setConcept(g.id.slice(2)); go('athenaeum'); }
    else if (g.type === 'note') go('grimoire');
  };
  const sel = graph.nodes.find((n) => n.id === selected);

  if (!workspace) return <Empty title="Open a workspace to see its soul" />;
  return (
    <div className="flex h-full">
      <div className="relative min-w-0 flex-1">
        <div className="absolute left-3 top-3 z-10 flex flex-wrap items-center gap-2 rounded-lg bg-obsidian/90 p-2 shadow-rim backdrop-blur">
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search nodes…" className="!h-7 !w-48" />
          {(['files', 'directories', 'symbols', 'concepts', 'notes'] as Include[]).map((k) => (
            <button key={k} onClick={() => setInclude((s) => (s.includes(k) ? s.filter((x) => x !== k) : [...s, k]))} className={`rounded px-2 py-0.5 text-[11px] ${include.includes(k) ? 'bg-violet-deep/40 text-violet-pale' : 'text-muted'}`}>{k}</button>
          ))}
          <Toggle checked={verifiedOnly} onChange={setVerifiedOnly} label={<span className="text-[11px] text-muted">Verified only</span>} />
          <Button size="sm" variant="quiet" onClick={() => void load()}><RefreshCw size={12} /></Button>
          <Button size="sm" variant={ghosts ? 'primary' : 'ghost'} onClick={async () => setGhosts(ghosts ? null : await call('graph.ghosts', { workspaceId: workspace.id }))}><Ghost size={12} /> Ghost Files</Button>
        </div>
        <div className="absolute bottom-3 left-3 z-10 flex gap-3 rounded-lg bg-obsidian/90 px-3 py-1.5 text-[10.5px] text-muted shadow-rim">
          <span><span className="mr-1 inline-block h-px w-5 bg-violet align-middle" />static (verified)</span>
          <span><span className="mr-1 inline-block w-5 border-t border-dashed border-violet-spectral align-middle" />inferred</span>
          <span>{graph.nodes.length} nodes · {graph.edges.length} links{graph.truncated ? ' (truncated)' : ''}</span>
          <span>double-click to open</span>
        </div>
        {graph.nodes.length && Object.keys(pos).length ? (
          <ReactFlow key={layoutRound} className="soulmap" nodes={nodes} edges={edges} onNodeClick={onClick} onNodeDoubleClick={onDouble} onPaneClick={() => setSelected(null)} fitView minZoom={0.05} maxZoom={2.5} colorMode="dark" nodesConnectable={false} onlyRenderVisibleElements>
            <Background color="#141417" gap={28} />
            <MiniMap pannable zoomable nodeColor={(n) => COLORS[graph.nodes.find((x) => x.id === n.id)?.type ?? 'file']} maskColor="rgba(3,2,5,0.75)" />
            <Controls showInteractive={false} />
          </ReactFlow>
        ) : <Empty title="The map is still dark">{prog?.state === 'indexing' ? 'Files will appear as they are indexed.' : 'Index files or build a concept map to populate it.'}</Empty>}
      </div>
      {(sel || ghosts) && (
        <aside className="w-[340px] shrink-0 overflow-auto border-l hairline bg-void/60 p-4">
          {sel && (
            <div className="mb-5">
              <div className="text-[10px] uppercase tracking-wider text-muted">{sel.type}</div>
              <h3 className="script text-xl text-violet-pale">{sel.label}</h3>
              {sel.ref && <p className="font-mono text-[11px] text-muted">{sel.ref.relPath}</p>}
              {typeof sel.meta?.summary === 'string' && <p className="mt-2 text-[12.5px] text-[#c4c4cc]">{sel.meta.summary}</p>}
              <div className="mt-2 flex flex-wrap gap-1">{Object.entries(sel.meta ?? {}).filter(([k]) => k !== 'summary').map(([k, v]) => <Badge key={k}>{k}: {String(v)}</Badge>)}</div>
              <p className="mt-3 text-[11px] text-muted">{graph.edges.filter((e) => e.source === sel.id || e.target === sel.id).length} connections · {graph.edges.filter((e) => (e.source === sel.id || e.target === sel.id) && !e.verified).length} inferred</p>
              <Button size="sm" className="mt-2" onClick={() => onDouble({} as never, { id: sel.id } as Node)}>Open</Button>
            </div>
          )}
          {ghosts && (
            <div>
              <h3 className="rite mb-2 text-[10.5px] text-violet-pale/80">Ghost Files</h3>
              <p className="mb-3 text-[11px] text-muted">“Confirmed” findings are mechanically certain. “Heuristic” ones are likely but need your judgement (dynamic imports, entry points, reflection).</p>
              {ghosts.map((g, i) => (
                <button key={i} onClick={() => g.refs[0] && openSource({ relPath: g.refs[0].relPath, line: g.refs[0].startLine })} className="mb-1.5 block w-full rounded-md bg-surface p-2 text-left shadow-rim hover:bg-[#1f1f23]">
                  <div className="flex items-center gap-1.5"><Badge tone={g.confidence === 'confirmed' ? 'bad' : 'warn'}>{g.confidence}</Badge><span className="text-[10.5px] text-muted">{g.kind.replace(/_/g, ' ')}</span></div>
                  <div className="mt-1 truncate text-[12px]">{g.title}</div>
                  <div className="text-[11px] text-muted">{g.detail}</div>
                </button>
              ))}
              {!ghosts.length && <p className="text-xs text-muted">No ghosts found.</p>}
            </div>
          )}
        </aside>
      )}
    </div>
  );
}
