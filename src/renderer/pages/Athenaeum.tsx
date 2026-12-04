import { motion } from 'motion/react';
import { Calculator, Layers, Plus, Sparkles, Swords, Wand2 } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { Concept, Flashcard } from '@shared/types';
import { Markdown } from '../components/Markdown';
import { Badge, Button, Empty, Input, Panel, Progress, Select, Tabs } from '../components/ui';
import { AskPanel, LEVELS, type AskRequest } from '../features/ask/AskPanel';
import { call } from '../lib/api';
import { attempt, useApp } from '../stores/app';

export default function Athenaeum() {
  const { workspace, agents, conceptId, setConcept, go, settings } = useApp();
  const [concepts, setConcepts] = useState<Concept[]>([]);
  const [topic, setTopic] = useState(workspace?.topic ?? '');
  const [level, setLevel] = useState(settings?.defaultLevel ?? 'intermediate');
  const [busy, setBusy] = useState(false);
  const [genError, setGenError] = useState<string | null>(null);
  const [pending, setPending] = useState<AskRequest | null>(null);
  const [next, setNext] = useState<{ concept: Concept | null; reason: string } | null>(null);
  const [tab, setTab] = useState<'learn' | 'cards' | 'math'>('learn');
  const oracleReady = !!agents.find((a) => a.id === 'oracle' && a.enabled && (a.providerId || a.runtimeId !== 'native'));

  const load = useCallback(async () => {
    if (!workspace) return;
    const [c, n] = await Promise.all([call('concepts.list', { workspaceId: workspace.id }), call('concepts.next', { workspaceId: workspace.id })]);
    setConcepts(c); setNext(n);
    return c;
  }, [workspace]);

  const generate = useCallback(async (t: string) => {
    if (!workspace || !t.trim()) return;
    setBusy(true);
    setGenError(null);
    const r = await call('concepts.generate', { workspaceId: workspace.id, topic: t.trim(), level }).catch((e: Error) => { setGenError(e.message); return undefined; });
    if (r) useApp.getState().toast('The learning map is drawn.', 'success');
    setBusy(false);
    if (r) { setConcepts(r); void load(); }
  }, [workspace, level, load]);

  useEffect(() => {
    void load().then((c) => {
      // A new concept workspace with a teacher available draws its own map immediately.
      if (c && !c.length && workspace?.type === 'concept' && workspace.topic && oracleReady) void generate(workspace.topic);
    });
  }, [workspace?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const cur = concepts.find((c) => c.id === conceptId) ?? null;
  const select = (c: Concept) => { setConcept(c.id); void call('concepts.viewed', { id: c.id }); };
  const byId = useMemo(() => new Map(concepts.map((c) => [c.id, c])), [concepts]);
  const roots = concepts.filter((c) => !c.parentId || !byId.has(c.parentId));
  const children = (id: string) => concepts.filter((c) => c.parentId === id);

  const teach = (c: Concept, how: string) => {
    setPending({ id: `${Date.now()}-${c.id}`, request: `${how} "${c.name}"${workspace?.topic && workspace.topic !== c.name ? ` in the context of ${workspace.topic}` : ''}. ${c.summary}` });
  };

  if (!workspace) return <Empty title="Open a workspace to study" />;
  return (
    <div className="flex h-full">
      <aside className="flex w-[300px] shrink-0 flex-col border-r hairline bg-void/50">
        <div className="space-y-2 border-b hairline p-3">
          <h1 className="rite text-sm text-violet-pale glow-text">The Athenaeum</h1>
          <form className="flex gap-1.5" onSubmit={(e) => { e.preventDefault(); void generate(topic); }}>
            <Input value={topic} onChange={(e) => setTopic(e.target.value)} placeholder="Topic to map…" />
            <Button type="submit" size="sm" variant="primary" disabled={busy || !topic.trim() || !oracleReady} title={oracleReady ? 'Generate a concept map' : 'The Oracle needs a model provider'}><Wand2 size={12} /></Button>
          </form>
          {!oracleReady && <p className="text-[11px] text-warn">Assign a model to the Oracle to generate maps and lessons. You can still add concepts by hand.</p>}
          {busy && <p className="text-[11px] text-violet-pale">Drawing the learning map… local models can take a minute.</p>}
          {genError && <p role="alert" className="text-[11px] text-bad">{genError}</p>}
        </div>
        {next?.concept && (
          <button onClick={() => select(next.concept!)} className="m-2 rounded-lg bg-violet-deep/15 p-2.5 text-left shadow-[inset_0_0_0_1px_#3b3466]">
            <div className="text-[10px] uppercase tracking-wider text-violet-pale/80">Recommended next</div>
            <div className="text-[13px]">{next.concept.name}</div>
            <div className="text-[11px] text-muted">{next.reason}</div>
          </button>
        )}
        <div className="min-h-0 flex-1 overflow-auto p-1.5">
          {roots.map((c) => <ConceptItem key={c.id} c={c} depth={0} children={children} active={cur?.id} onSelect={select} byId={byId} />)}
          {!concepts.length && <p className="p-4 text-center text-xs text-muted">No concepts yet.</p>}
        </div>
        <AddConcept onAdd={async (name) => { await attempt(() => call('concepts.add', { workspaceId: workspace.id, name, summary: '', parentId: cur?.id ?? null })); void load(); }} />
      </aside>

      <section className="flex min-w-0 flex-1 flex-col">
        <div className="flex h-11 shrink-0 items-center gap-3 border-b hairline px-4">
          <Tabs value={tab} onChange={setTab} items={[{ id: 'learn', label: 'Learn' }, { id: 'cards', label: <span className="flex items-center gap-1"><Layers size={12} /> Flashcards</span> }, { id: 'math', label: <span className="flex items-center gap-1"><Calculator size={12} /> Maths</span> }]} />
          <div className="flex-1" />
          <Select value={level} onChange={(e) => setLevel(e.target.value as typeof level)} className="!h-7 !w-auto text-xs">{LEVELS.map((l) => <option key={l.id} value={l.id}>{l.label}</option>)}</Select>
        </div>
        {tab === 'learn' && (
          <div className="flex min-h-0 flex-1">
            <div className="min-w-0 flex-1">
              {cur ? (
                <div className="flex h-full flex-col">
                  <motion.div key={cur.id} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} className="shrink-0 border-b hairline px-6 py-5">
                    <div className="flex items-start gap-3">
                      <div className="flex-1">
                        <h2 className="script text-3xl text-violet-pale">{cur.name}</h2>
                        <p className="mt-1 text-[13px] text-[#c4c4cc]">{cur.summary || 'No summary yet.'}</p>
                        {cur.prerequisites.length > 0 && <div className="mt-2 flex flex-wrap items-center gap-1 text-[11px] text-muted">Builds on: {cur.prerequisites.map((p) => byId.get(p)).filter(Boolean).map((p) => <button key={p!.id} onClick={() => select(p!)} className="rounded bg-surface px-1.5 py-0.5 text-violet-pale shadow-rim">{p!.name}</button>)}</div>}
                      </div>
                      <div className="w-40 text-right text-[11px] text-muted">
                        <Badge tone={cur.origin === 'document' ? 'ok' : cur.origin === 'model' ? 'violet' : 'muted'} title="document: grounded in imported material; model: general knowledge">{cur.origin === 'document' ? 'from your material' : cur.origin === 'model' ? 'general knowledge' : 'added by you'}</Badge>
                        <div className="mt-2">Demonstrated mastery</div>
                        <Progress value={cur.mastery} className="mt-1" />
                        <div className="mt-0.5">{cur.attempts ? `${Math.round(cur.mastery * 100)}% over ${cur.attempts} answers` : `viewed ${cur.viewed}×, not assessed`}</div>
                      </div>
                    </div>
                    <div className="mt-3 flex flex-wrap gap-1.5">
                      <Button size="sm" variant="primary" disabled={!oracleReady} onClick={() => teach(cur, 'Teach me')}><Sparkles size={12} /> Teach me</Button>
                      <Button size="sm" disabled={!oracleReady} onClick={() => teach(cur, 'Give the intuition and an analogy for')}>Intuition</Button>
                      <Button size="sm" disabled={!oracleReady} onClick={() => teach(cur, 'Derive step by step the key results of')}>Derivation</Button>
                      <Button size="sm" disabled={!oracleReady} onClick={() => teach(cur, 'Work through two numerical examples of')}>Worked examples</Button>
                      <Button size="sm" disabled={!oracleReady} onClick={() => teach(cur, 'List the common misconceptions about')}>Misconceptions</Button>
                      <Button size="sm" onClick={() => go('trial')}><Swords size={12} /> Practise</Button>
                    </div>
                  </motion.div>
                  <div className="min-h-0 flex-1"><AskPanel pending={pending} onPendingConsumed={() => setPending(null)} /></div>
                </div>
              ) : <Empty title="Choose a concept to illuminate">Concepts from your imported material are marked separately from general knowledge. Mastery only rises through assessments.</Empty>}
            </div>
          </div>
        )}
        {tab === 'cards' && <Cards concept={cur} />}
        {tab === 'math' && <MathPad />}
      </section>
    </div>
  );
}

function ConceptItem({ c, depth, children, active, onSelect, byId }: { c: Concept; depth: number; children: (id: string) => Concept[]; active?: string; onSelect: (c: Concept) => void; byId: Map<string, Concept> }) {
  const kids = children(c.id);
  const ready = c.prerequisites.every((p) => (byId.get(p)?.mastery ?? 1) >= 0.6);
  return (
    <div>
      <button onClick={() => onSelect(c)} style={{ paddingLeft: 10 + depth * 14 }} className={`flex w-full items-center gap-2 rounded-md py-1.5 pr-2 text-left ${active === c.id ? 'bg-violet-deep/20' : 'hover:bg-surface'}`}>
        <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: c.mastery >= 0.7 ? '#7FD1AE' : c.attempts ? '#E6C26E' : c.viewed ? '#9d8cf2' : '#26262b' }} title={c.mastery >= 0.7 ? 'demonstrated' : c.attempts ? 'practising' : c.viewed ? 'viewed' : 'unseen'} />
        <span className={`truncate text-[12.5px] ${ready ? '' : 'text-muted'}`}>{c.name}</span>
      </button>
      {kids.map((k) => <ConceptItem key={k.id} c={k} depth={depth + 1} children={children} active={active} onSelect={onSelect} byId={byId} />)}
    </div>
  );
}

function AddConcept({ onAdd }: { onAdd: (name: string) => Promise<void> }) {
  const [name, setName] = useState('');
  return (
    <form className="flex gap-1.5 border-t hairline p-2" onSubmit={async (e) => { e.preventDefault(); if (name.trim()) { await onAdd(name.trim()); setName(''); } }}>
      <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Add a concept" />
      <Button type="submit" size="sm"><Plus size={12} /></Button>
    </form>
  );
}

function Cards({ concept }: { concept: Concept | null }) {
  const { workspace } = useApp();
  const [cards, setCards] = useState<Flashcard[]>([]);
  const [flip, setFlip] = useState(false);
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => { if (workspace) setCards(await call('cards.list', { workspaceId: workspace.id })); }, [workspace]);
  useEffect(() => { void load(); }, [load]);
  const due = cards.filter((c) => c.dueAt <= Date.now());
  const card = due[0];
  if (!workspace) return null;
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-4 p-8">
      <div className="text-xs text-muted">{due.length} due · {cards.length} total</div>
      {card ? (
        <motion.button key={card.id + String(flip)} onClick={() => setFlip(!flip)} initial={{ rotateY: 90, opacity: 0 }} animate={{ rotateY: 0, opacity: 1 }} transition={{ duration: 0.25 }}
          className="panel ornament flex min-h-[220px] w-[560px] items-center justify-center p-8 text-center">
          <Markdown text={flip ? card.back : card.front} className="text-[16px]" />
        </motion.button>
      ) : <Empty title="No cards are due">Generate cards from a concept or come back later.</Empty>}
      {card && flip && (
        <div className="flex gap-2">
          {(['again', 'hard', 'good', 'easy'] as const).map((g) => <Button key={g} variant={g === 'good' ? 'primary' : 'ghost'} onClick={async () => { await call('cards.review', { id: card.id, grade: g }); setFlip(false); void load(); }}>{g}</Button>)}
        </div>
      )}
      <Button disabled={busy} onClick={async () => { setBusy(true); const r = await attempt(() => call('cards.generate', { workspaceId: workspace.id, conceptId: concept?.id ?? null, topic: concept ? null : workspace.topic ?? workspace.name, count: 8 }), 'Cards conjured.'); setBusy(false); if (r) setCards(r); }}>
        <Layers size={13} /> {busy ? 'Conjuring…' : `Generate cards${concept ? ` for ${concept.name}` : ''}`}
      </Button>
    </div>
  );
}

function MathPad() {
  const [expr, setExpr] = useState('derivative(sin(x) * x^2, x)');
  const [hist, setHist] = useState<Array<{ expr: string; result: string; latex: string | null; error: string | null }>>([]);
  return (
    <div className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-3 overflow-auto p-6">
      <Panel title="Restricted maths engine" bodyClass="p-4">
        <form className="flex gap-2" onSubmit={async (e) => { e.preventDefault(); const r = await call('math.evaluate', { expression: expr }); setHist((h) => [{ expr, ...r }, ...h]); }}>
          <Input value={expr} onChange={(e) => setExpr(e.target.value)} className="font-mono" />
          <Button type="submit" variant="primary">Evaluate</Button>
        </form>
        <p className="mt-2 text-[11px] text-muted">Arithmetic, units (5 cm to inch), matrices (det([1,2;3,4])), statistics, complex numbers, derivative(f, x) and simplify(f). No code is executed.</p>
      </Panel>
      {hist.map((h, i) => (
        <div key={i} className="rounded-lg bg-void p-3 shadow-rim">
          <div className="font-mono text-[12px] text-muted">{h.expr}</div>
          {h.error ? <div className="mt-1 text-[13px] text-bad">{h.error}</div> : h.latex ? <Markdown text={`$$${h.latex}$$`} /> : <div className="mt-1 font-mono text-[14px]">{h.result}</div>}
        </div>
      ))}
    </div>
  );
}
