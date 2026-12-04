import { clsx } from 'clsx';
import { AnimatePresence, motion } from 'motion/react';
import { BookmarkPlus, Brain, CircleStop, Send, Sparkles } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { AskInput } from '@shared/schemas';
import type { ExecutionMode, ExplanationLevel, Message, SourceRef } from '@shared/types';
import { Markdown } from '../../components/Markdown';
import { AgentSigil } from '../../components/Sigil';
import { Badge, Button, Select, Toggle } from '../../components/ui';
import { call, fmtTokens } from '../../lib/api';
import { attempt, useApp } from '../../stores/app';
import { useExec, type ExecutionView } from '../../stores/executions';

export const LEVELS: Array<{ id: ExplanationLevel; label: string }> = [
  { id: 'beginner', label: 'Absolute beginner' }, { id: 'foundational', label: 'Foundational' }, { id: 'intermediate', label: 'Intermediate' },
  { id: 'advanced', label: 'Advanced' }, { id: 'mastery', label: 'Mastery' }, { id: 'exam', label: 'Examination' }, { id: 'research', label: 'Research' },
];
export const MODES: Array<{ id: ExecutionMode; label: string; hint: string }> = [
  { id: 'guided', label: 'Guided Séance', hint: 'The Medium chooses the fewest entities needed' },
  { id: 'direct', label: 'Spirit Channel', hint: 'Talk to exactly one entity' },
  { id: 'coven', label: 'Coven Selection', hint: 'Only the entities you choose' },
  { id: 'grand', label: 'Grand Séance', hint: 'An autonomous supervisor plans and delegates' },
  { id: 'ritual', label: 'Ritual', hint: 'Run a saved workflow' },
];

export interface AskRequest { id?: string; request: string; selection?: AskInput['selection']; action?: AskInput['action'] }

/** Pending requests already sent; guards against re-sending the same request if a panel remounts. */
const consumed = new Set<string>();

/** Conversation with the Coven: mode, entities, level, memory, streaming answer and citations. */
export function AskPanel({ pending, onPendingConsumed, compact = false }: { pending?: AskRequest | null; onPendingConsumed?: () => void; compact?: boolean }) {
  const { workspace, agents, settings, conversationId, setConversation, openSource, toast } = useApp();
  const execs = useExec((s) => s.byId);
  const execConv = useExec((s) => s.conv);
  const completedTick = useExec((s) => s.completedTick);
  const track = useExec((s) => s.track);
  const [messages, setMessages] = useState<Message[]>([]);
  const [text, setText] = useState('');
  const [mode, setMode] = useState<ExecutionMode>('guided');
  const [selected, setSelected] = useState<string[]>([]);
  const [level, setLevel] = useState<ExplanationLevel>(settings?.defaultLevel ?? 'intermediate');
  const [memory, setMemory] = useState(true);
  const [workflowId, setWorkflowId] = useState<string | null>(null);
  const [workflows, setWorkflows] = useState<Array<{ id: string; name: string }>>([]);
  // The live run is derived from the store, so a remounted panel still shows an in-flight séance.
  const current = useMemo(() => {
    if (!conversationId) return null;
    const ids = Object.keys(execConv).filter((id) => execConv[id] === conversationId && execs[id]);
    return ids.sort((a, b) => (execs[b]!.startedAt - execs[a]!.startedAt))[0] ?? null;
  }, [execConv, execs, conversationId]);
  const [saved, setSaved] = useState<Record<string, boolean>>({});
  const scroller = useRef<HTMLDivElement>(null);

  const live = current ? execs[current] : undefined;
  const running = live?.status === 'running';
  const enabled = agents.filter((a) => a.enabled);

  useEffect(() => { void call('wf.list').then((w) => setWorkflows(w.map((x) => ({ id: x.id, name: x.name })))).catch(() => undefined); }, []);
  useEffect(() => {
    if (!conversationId) { setMessages([]); return; }
    void call('conv.messages', { id: conversationId }).then(setMessages).catch(() => setMessages([]));
  }, [conversationId]);
  useEffect(() => {
    if (conversationId && completedTick) void call('conv.messages', { id: conversationId }).then(setMessages);
  }, [completedTick]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { scroller.current?.scrollTo({ top: scroller.current.scrollHeight, behavior: 'smooth' }); }, [messages.length, live?.steps]);
  useEffect(() => {
    const summon = (e: Event) => { const id = (e as CustomEvent<string>).detail; setMode('direct'); setSelected([id]); };
    window.addEventListener('seance:summon', summon);
    return () => window.removeEventListener('seance:summon', summon);
  }, []);

  const send = async (req: AskRequest) => {
    if (!workspace || !req.request.trim()) return;
    if (mode === 'direct' && selected.length !== 1) { toast('Spirit Channel needs exactly one entity. Choose it below.', 'error'); return; }
    if (mode === 'coven' && !selected.length) { toast('Choose the entities for your Coven Selection.', 'error'); return; }
    if (mode === 'ritual' && !workflowId) { toast('Choose a ritual to run.', 'error'); return; }
    const res = await attempt(() => call('exec.ask', {
      workspaceId: workspace.id, conversationId, request: req.request, mode, agentIds: mode === 'guided' ? [] : selected, supervisorId: mode === 'grand' ? selected[0] ?? null : null,
      workflowId, level, memoryEnabled: memory, selection: req.selection ?? null, action: req.action ?? null,
    }));
    if (!res) return;
    track(res.executionId, res.conversationId);
    if (res.conversationId !== conversationId) setConversation(res.conversationId);
    setMessages((m) => [...m, { id: `tmp-${res.executionId}`, conversationId: res.conversationId, role: 'user', agentId: null, content: req.selection ? `${req.request}\n\n> Selection: ${req.selection.relPath}:${req.selection.startLine}-${req.selection.endLine}` : req.request, citations: [], executionId: res.executionId, createdAt: Date.now() }]);
    setText('');
  };

  useEffect(() => {
    if (!pending) return;
    onPendingConsumed?.();
    if (pending.id) { if (consumed.has(pending.id)) return; consumed.add(pending.id); }
    void send(pending);
  }, [pending]); // eslint-disable-line react-hooks/exhaustive-deps

  const cite = (r: SourceRef) => openSource({ relPath: r.relPath, line: r.startLine, endLine: r.endLine, page: r.page });
  const save = async (m: Message) => {
    if (!workspace) return;
    const firstLine = messages[messages.findIndex((x) => x.id === m.id) - 1]?.content.split('\n')[0] ?? 'Explanation';
    const r = await attempt(() => call('mem.save', { workspaceId: workspace.id, type: 'semantic', title: firstLine.slice(0, 140), content: m.content.replace(/\n---\n\*\*Sentinel:\*\*[\s\S]*$/, ''), sources: m.citations.filter((c) => c.status === 'verified').map(({ status: _s, note: _n, ...rest }) => rest), concepts: [], agentId: m.agentId, executionId: m.executionId }), 'Inscribed in the Grimoire.');
    if (r) setSaved((s) => ({ ...s, [m.id]: true }));
  };

  const shown = useMemo(() => messages.filter((m) => !(running && m.executionId === current && m.role === 'assistant')), [messages, running, current]);

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex shrink-0 flex-wrap items-center gap-1.5 border-b hairline px-3 py-2">
        <Select aria-label="Execution mode" value={mode} onChange={(e) => { setMode(e.target.value as ExecutionMode); setSelected([]); }} className="!h-7 !w-auto text-xs" title={MODES.find((m) => m.id === mode)?.hint}>
          {MODES.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
        </Select>
        <Select aria-label="Explanation level" value={level} onChange={(e) => setLevel(e.target.value as ExplanationLevel)} className="!h-7 !w-auto text-xs">
          {LEVELS.map((l) => <option key={l.id} value={l.id}>{l.label}</option>)}
        </Select>
        {mode === 'ritual' && (
          <Select aria-label="Ritual" value={workflowId ?? ''} onChange={(e) => setWorkflowId(e.target.value || null)} className="!h-7 !w-auto text-xs">
            <option value="">Choose ritual…</option>{workflows.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
          </Select>
        )}
        <div className="flex-1" />
        <Toggle checked={memory} onChange={setMemory} label={<span className="flex items-center gap-1 text-[11px] text-muted"><Brain size={12} /> Memory</span>} />
        <Button size="sm" variant="quiet" onClick={() => setConversation(null)}>New</Button>
      </div>
      {(mode === 'direct' || mode === 'coven' || mode === 'grand') && (
        <div className="flex shrink-0 flex-wrap gap-1 border-b hairline px-3 py-2">
          {enabled.filter((a) => mode !== 'grand' || a.capabilities.includes('delegate')).map((a) => {
            const on = selected.includes(a.id);
            return (
              <button key={a.id} onClick={() => setSelected((s) => (mode === 'coven' ? (on ? s.filter((x) => x !== a.id) : [...s, a.id]) : [a.id]))}
                className={clsx('flex items-center gap-1.5 rounded-full py-0.5 pl-0.5 pr-2.5 text-[11.5px] transition-colors', on ? 'bg-violet-deep/30 text-moon shadow-[inset_0_0_0_1px_#9d8cf2]' : 'bg-void text-muted shadow-rim hover:text-moon')}>
                <AgentSigil avatar={a.avatar} accent={a.accent} state={on ? 'queued' : 'dormant'} size={22} />
                {a.name.replace(/^The /, '')}
              </button>
            );
          })}
        </div>
      )}

      <div ref={scroller} className="min-h-0 flex-1 space-y-4 overflow-auto px-4 py-4">
        {!shown.length && !live && (
          <div className="pt-10 text-center">
            <Sparkles className="mx-auto text-violet/60" size={22} />
            <p className="script mt-2 text-lg text-violet-pale/90">Ask the Coven</p>
            <p className="mx-auto mt-1 max-w-[280px] text-xs text-muted">How does authentication work? · Explain the complete architecture · What should I understand before modifying this module?</p>
          </div>
        )}
        {shown.map((m) => (
          <motion.div key={m.id} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} className={m.role === 'user' ? 'ml-8' : ''}>
            {m.role === 'user' ? (
              <div className="selectable rounded-lg bg-surface px-3 py-2 text-[13px] leading-relaxed shadow-rim whitespace-pre-wrap">{m.content}</div>
            ) : (
              <div>
                <div className="mb-1 flex items-center gap-2">
                  {(() => { const a = agents.find((x) => x.id === m.agentId); return a ? <><AgentSigil avatar={a.avatar} accent={a.accent} state="completed" size={20} /><span className="text-[11px] text-muted">{a.name}</span></> : null; })()}
                  <div className="flex-1" />
                  <CitationSummary citations={m.citations} />
                  <motion.button whileTap={{ scale: 0.9 }} onClick={() => void save(m)} disabled={saved[m.id]} title="Save to the Grimoire" className="text-muted hover:text-violet-pale disabled:text-violet-spectral"><BookmarkPlus size={14} /></motion.button>
                </div>
                <Markdown text={m.content} citations={m.citations} onCite={cite} className={compact ? 'text-[13px]' : ''} />
              </div>
            )}
          </motion.div>
        ))}
        {live && running && <LiveExecution v={live} onCite={cite} />}
      </div>

      <form className="shrink-0 border-t hairline p-3" onSubmit={(e) => { e.preventDefault(); void send({ request: text }); }}>
        <div className="flex items-end gap-2 rounded-lg bg-void p-1.5 shadow-rim focus-within:shadow-[inset_0_0_0_1px_#3b3466]">
          <textarea value={text} onChange={(e) => setText(e.target.value)} rows={2} placeholder={workspace ? 'Ask a question…' : 'Open a workspace first'} disabled={!workspace}
            onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); void send({ request: text }); } }}
            className="max-h-40 min-h-[40px] flex-1 resize-none bg-transparent px-2 py-1.5 text-[13px] text-moon placeholder:text-muted/60 focus:outline-none" />
          {running ? (
            <Button type="button" variant="danger" size="sm" onClick={() => void call('exec.cancel', { id: current! })}><CircleStop size={13} /> Cancel</Button>
          ) : (
            <Button type="submit" variant="primary" size="sm" disabled={!text.trim() || !workspace}><Send size={13} /> Summon</Button>
          )}
        </div>
      </form>
    </div>
  );
}

function CitationSummary({ citations }: { citations: Message['citations'] }) {
  if (!citations.length) return <Badge tone="muted" title="No source citations: treat as general knowledge">uncited</Badge>;
  const ok = citations.filter((c) => c.status === 'verified').length;
  return <Badge tone={ok === citations.length ? 'ok' : 'warn'} title="Sentinel checks that cited files and lines exist; not that claims are correct">{ok}/{citations.length} sources verified</Badge>;
}

/** Compact live view of a running execution: real steps, tools and streamed text. */
export function LiveExecution({ v, onCite }: { v: ExecutionView; onCite: (r: SourceRef) => void }) {
  const agents = useApp((s) => s.agents);
  const steps = v.plan?.steps.map((s) => v.steps[s.id]).filter(Boolean) ?? [];
  const active = steps.filter((s) => s!.state === 'active');
  const streaming = [...steps].reverse().find((s) => s!.text && !agents.find((a) => a.id === s!.agentId)?.deterministic);
  return (
    <div className="rounded-lg bg-void/70 p-3 shadow-rim">
      <div className="flex flex-wrap items-center gap-2">
        {steps.map((s) => { const a = agents.find((x) => x.id === s!.agentId); return a ? <AgentSigil key={s!.id} avatar={a.avatar} accent={a.accent} state={s!.state} size={26} label={a.name} /> : null; })}
        <div className="flex-1" />
        <span className="font-mono text-[10.5px] text-muted">{fmtTokens(v.tokens.input + v.tokens.output)} tok{v.tokens.estimated ? ' (est.)' : ''}</span>
      </div>
      <AnimatePresence>
        {active.map((s) => {
          const a = agents.find((x) => x.id === s!.agentId);
          const tool = s!.tools[s!.tools.length - 1];
          return (
            <motion.div key={s!.id} initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} className="mt-2 text-[11.5px] text-muted">
              <span style={{ color: a?.accent }}>{a?.name}</span> — {s!.task}{tool ? <span className="ml-1 font-mono text-[10.5px] text-violet-pale/70">· {tool.tool}{tool.done ? ' ✓' : '…'}</span> : null}
            </motion.div>
          );
        })}
      </AnimatePresence>
      {v.approval && <ApprovalBar v={v} />}
      {streaming?.text && <div className="mt-3 border-t hairline pt-3"><Markdown text={streaming.text} onCite={onCite} /></div>}
    </div>
  );
}

function ApprovalBar({ v }: { v: ExecutionView }) {
  return (
    <div className="mt-3 flex items-center gap-2 rounded-md bg-surface p-2 shadow-[inset_0_0_0_1px_#3b3466]">
      <span className="flex-1 text-xs">Approval needed: {v.approval!.message}</span>
      <Button size="sm" variant="danger" onClick={() => void call('exec.approve', { id: v.id, stepId: v.approval!.stepId, approved: false })}>Decline</Button>
      <Button size="sm" variant="primary" onClick={() => void call('exec.approve', { id: v.id, stepId: v.approval!.stepId, approved: true })}>Approve</Button>
    </div>
  );
}
