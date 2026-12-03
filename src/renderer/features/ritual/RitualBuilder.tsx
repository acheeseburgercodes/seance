import { addEdge, Background, Controls, Handle, MiniMap, Position, ReactFlow, useEdgesState, useNodesState, type Connection, type Edge, type Node, type NodeProps } from '@xyflow/react';
import { AlertTriangle, Plus, Save, Trash2 } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import type { ValidationIssue } from '@shared/ipc';
import type { WorkflowDef } from '@shared/schemas';
import { Button, Field, Input, Select } from '../../components/ui';
import { call } from '../../lib/api';
import { attempt, useApp } from '../../stores/app';

type NodeType = WorkflowDef['nodes'][number]['type'];
type Data = WorkflowDef['nodes'][number]['data'] & Record<string, unknown>;

const TYPES: Array<{ type: NodeType; label: string; color: string }> = [
  { type: 'retrieval', label: 'Retrieval', color: '#8950E6' }, { type: 'agent', label: 'Agent', color: '#A779FF' }, { type: 'parallel', label: 'Parallel group', color: '#7C5CFF' },
  { type: 'condition', label: 'Condition', color: '#E6C26E' }, { type: 'memory', label: 'Memory', color: '#9D7BD8' }, { type: 'verify', label: 'Verification', color: '#C9B6FF' },
  { type: 'approval', label: 'User approval', color: '#E5727F' }, { type: 'output', label: 'Output', color: '#7FD1AE' },
];

function RitualNode({ data, type, selected }: NodeProps<Node<Data>>) {
  const t = TYPES.find((x) => x.type === type)!;
  const agents = useApp((s) => s.agents);
  const a = agents.find((x) => x.id === data.agentId);
  return (
    <div className="min-w-[150px] rounded-lg bg-surface px-3 py-2 text-[12px]" style={{ boxShadow: `inset 0 0 0 1px ${selected ? t.color : '#2D203F'}${data.__error ? ', 0 0 0 1px #E5727F' : ''}` }}>
      <Handle type="target" position={Position.Top} style={{ background: t.color }} />
      <div className="text-[9.5px] uppercase tracking-wider" style={{ color: t.color }}>{t.label}</div>
      <div className="truncate text-moon">{data.label || a?.name || data.query || data.condition || '—'}</div>
      {type === 'condition' ? (
        <>
          <Handle id="true" type="source" position={Position.Bottom} style={{ left: '30%', background: '#7FD1AE' }} />
          <Handle id="false" type="source" position={Position.Bottom} style={{ left: '70%', background: '#E5727F' }} />
        </>
      ) : type !== 'output' && <Handle type="source" position={Position.Bottom} style={{ background: t.color }} />}
    </div>
  );
}
const nodeTypes = Object.fromEntries(TYPES.map((t) => [t.type, RitualNode]));

export function RitualBuilder() {
  const { agents, toast } = useApp();
  const [list, setList] = useState<Array<WorkflowDef & { id: string; updatedAt: number }>>([]);
  const [id, setId] = useState<string | null>(null);
  const [name, setName] = useState('New ritual');
  const [nodes, setNodes, onNodesChange] = useNodesState<Node<Data>>([]);
  const [edges, setEdges, onEdgesChange] = useEdgesState<Edge>([]);
  const [sel, setSel] = useState<string | null>(null);
  const [issues, setIssues] = useState<ValidationIssue[]>([]);

  const load = useCallback(async () => setList(await call('wf.list')), []);
  useEffect(() => { void load(); }, [load]);

  const toDef = (): WorkflowDef => ({
    id: id ?? undefined, name, description: '',
    nodes: nodes.map((n) => ({ id: n.id, type: n.type as NodeType, position: n.position, data: { label: n.data.label ?? '', agentId: n.data.agentId, task: n.data.task, condition: n.data.condition, query: n.data.query } })),
    edges: edges.map((e) => ({ id: e.id, source: e.source, target: e.target, label: e.sourceHandle === 'true' || e.sourceHandle === 'false' ? e.sourceHandle : undefined })),
  });

  const openDef = (w: WorkflowDef & { id: string }) => {
    setId(w.id); setName(w.name);
    setNodes(w.nodes.map((n) => ({ id: n.id, type: n.type, position: n.position, data: { ...n.data } })));
    setEdges(w.edges.map((e) => ({ id: e.id, source: e.source, target: e.target, sourceHandle: e.label, label: e.label, animated: false })));
    setIssues([]);
  };
  const fresh = () => {
    setId(null); setName('New ritual'); setSel(null); setIssues([]);
    setNodes([
      { id: 'n1', type: 'retrieval', position: { x: 80, y: 20 }, data: { label: 'Gather evidence' } },
      { id: 'n2', type: 'agent', position: { x: 80, y: 130 }, data: { label: '', agentId: 'oracle', task: 'Explain using the evidence' } },
      { id: 'n3', type: 'verify', position: { x: 80, y: 240 }, data: { label: 'Check citations' } },
      { id: 'n4', type: 'output', position: { x: 80, y: 350 }, data: { label: 'Answer' } },
    ]);
    setEdges([{ id: 'e1', source: 'n1', target: 'n2' }, { id: 'e2', source: 'n2', target: 'n3' }, { id: 'e3', source: 'n2', target: 'n4' }]);
  };
  useEffect(() => { const h = () => fresh(); window.addEventListener('seance:ritual-builder', h); return () => window.removeEventListener('seance:ritual-builder', h); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const validate = async () => {
    const r = await call('wf.validate', toDef());
    setIssues(r);
    setNodes((ns) => ns.map((n) => ({ ...n, data: { ...n.data, __error: r.some((i) => i.nodeId === n.id && i.severity === 'error') } })));
    return r;
  };
  const save = async () => {
    const r = await validate();
    if (r.some((i) => i.severity === 'error')) { toast('Fix the errors before saving.', 'error'); return; }
    const w = await attempt(() => call('wf.save', toDef()), 'Ritual saved.');
    if (w) { setId(w.id); await load(); }
  };
  const add = (type: NodeType) => {
    const nid = `n${Date.now().toString(36)}`;
    setNodes((ns) => [...ns, { id: nid, type, position: { x: 260 + Math.random() * 80, y: 60 + ns.length * 40 }, data: { label: '' } }]);
    setSel(nid);
  };
  const onConnect = useCallback((c: Connection) => setEdges((es) => addEdge({ ...c, id: `e${Date.now().toString(36)}`, label: c.sourceHandle ?? undefined }, es)), [setEdges]);
  const selNode = nodes.find((n) => n.id === sel);
  const patch = (d: Partial<Data>) => setNodes((ns) => ns.map((n) => (n.id === sel ? { ...n, data: { ...n.data, ...d } } : n)));

  return (
    <div className="flex h-full">
      <aside className="flex w-56 shrink-0 flex-col gap-2 border-r hairline p-3">
        <Button variant="primary" size="sm" onClick={fresh}><Plus size={12} /> New ritual</Button>
        <div className="rite mt-2 text-[10px] text-muted">Saved rituals</div>
        <div className="min-h-0 flex-1 space-y-0.5 overflow-auto">
          {list.map((w) => <button key={w.id} onClick={() => openDef(w)} className={`block w-full truncate rounded px-2 py-1 text-left text-[12.5px] ${w.id === id ? 'bg-violet-deep/25' : 'hover:bg-surface'}`}>{w.name}</button>)}
          {!list.length && <p className="text-[11px] text-muted">None yet.</p>}
        </div>
        <div className="rite text-[10px] text-muted">Add node</div>
        <div className="grid grid-cols-2 gap-1">{TYPES.map((t) => <button key={t.type} onClick={() => add(t.type)} className="rounded bg-void px-1.5 py-1 text-left text-[11px] shadow-rim hover:bg-surface" style={{ color: t.color }}>{t.label}</button>)}</div>
      </aside>
      <div className="relative min-w-0 flex-1">
        {nodes.length ? (
          <ReactFlow nodes={nodes} edges={edges} onNodesChange={onNodesChange} onEdgesChange={onEdgesChange} onConnect={onConnect} nodeTypes={nodeTypes} onNodeClick={(_e, n) => setSel(n.id)} onPaneClick={() => setSel(null)} fitView colorMode="dark" deleteKeyCode={['Delete', 'Backspace']}>
            <Background color="#1f1630" gap={22} />
            <MiniMap pannable zoomable nodeColor="#5522A8" maskColor="rgba(3,2,5,0.7)" />
            <Controls showInteractive={false} />
          </ReactFlow>
        ) : (
          <div className="flex h-full items-center justify-center"><Button variant="primary" onClick={fresh}>Draw a new ritual</Button></div>
        )}
      </div>
      <aside className="flex w-72 shrink-0 flex-col gap-3 border-l hairline p-3">
        <Field label="Ritual name"><Input value={name} onChange={(e) => setName(e.target.value)} /></Field>
        <div className="flex gap-1.5">
          <Button size="sm" onClick={() => void validate()}>Validate</Button>
          <Button size="sm" variant="primary" onClick={() => void save()}><Save size={12} /> Save</Button>
          {id && <Button size="sm" variant="danger" onClick={async () => { await call('wf.delete', { id }); setId(null); setNodes([]); setEdges([]); await load(); }}><Trash2 size={12} /></Button>}
        </div>
        {selNode && (
          <div className="space-y-2 rounded-lg bg-void p-3 shadow-rim">
            <div className="text-[10px] uppercase tracking-wider text-muted">{selNode.type} node</div>
            <Field label="Label"><Input value={selNode.data.label ?? ''} onChange={(e) => patch({ label: e.target.value })} /></Field>
            {selNode.type === 'agent' && (
              <>
                <Field label="Agent"><Select value={selNode.data.agentId ?? ''} onChange={(e) => patch({ agentId: e.target.value })}><option value="">Choose…</option>{agents.filter((a) => a.enabled).map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</Select></Field>
                <Field label="Task"><Input value={selNode.data.task ?? ''} onChange={(e) => patch({ task: e.target.value })} placeholder="What this agent should do" /></Field>
              </>
            )}
            {selNode.type === 'retrieval' && <Field label="Query" hint="Empty uses the user's request"><Input value={selNode.data.query ?? ''} onChange={(e) => patch({ query: e.target.value })} /></Field>}
            {selNode.type === 'condition' && <Field label="Condition" hint="Regex tested on the upstream output; connect true/false handles"><Input value={selNode.data.condition ?? ''} onChange={(e) => patch({ condition: e.target.value })} placeholder="e.g. equation|formula" /></Field>}
            {selNode.type === 'approval' && <Field label="Message"><Input value={selNode.data.task ?? ''} onChange={(e) => patch({ task: e.target.value })} placeholder="Shown when the ritual pauses" /></Field>}
          </div>
        )}
        <div className="min-h-0 flex-1 space-y-1 overflow-auto">
          {issues.map((i, k) => <div key={k} className={`flex gap-1.5 text-[11.5px] ${i.severity === 'error' ? 'text-bad' : 'text-warn'}`}><AlertTriangle size={12} className="mt-0.5 shrink-0" />{i.message}</div>)}
          {issues.length === 0 && <p className="text-[11px] text-muted">Rituals run from the conversation panel in Ritual mode. Validation checks cycles, missing agents, unusable models and unconnected branches.</p>}
        </div>
      </aside>
    </div>
  );
}
