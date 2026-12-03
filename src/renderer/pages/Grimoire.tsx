import { motion } from 'motion/react';
import { Download, Edit3, Pin, PinOff, Plus, Share2, Trash2 } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import type { Conversation, MemoryRecord, MemoryType, Message } from '@shared/types';
import { Markdown } from '../components/Markdown';
import { Badge, Button, Empty, Input, Modal, Tabs, Textarea, Toggle } from '../components/ui';
import { call, fmtAgo } from '../lib/api';
import { attempt, useApp } from '../stores/app';

type Filter = 'all' | MemoryType | 'archive';

export default function Grimoire() {
  const { workspace, openSource, agents, setConversation, go, toast } = useApp();
  const [filter, setFilter] = useState<Filter>('all');
  const [q, setQ] = useState('');
  const [items, setItems] = useState<MemoryRecord[]>([]);
  const [sel, setSel] = useState<MemoryRecord | null>(null);
  const [edit, setEdit] = useState<{ title: string; content: string } | null>(null);
  const [convs, setConvs] = useState<Conversation[]>([]);
  const [conv, setConv] = useState<{ c: Conversation; m: Message[] } | null>(null);
  const [creating, setCreating] = useState(false);
  const [draft, setDraft] = useState({ title: '', content: '', type: 'semantic' as MemoryType });
  const [confirmReset, setConfirmReset] = useState(false);

  const load = useCallback(async () => {
    if (!workspace) return;
    if (filter === 'archive') setConvs(await call('conv.list', { workspaceId: workspace.id }));
    else setItems(await call('mem.search', { workspaceId: workspace.id, query: q, type: filter === 'all' ? null : filter, limit: 200 }));
  }, [workspace, filter, q]);
  useEffect(() => { const t = setTimeout(() => void load(), 150); return () => clearTimeout(t); }, [load]);

  const update = async (patch: Partial<{ title: string; content: string; pinned: boolean; shareExternal: boolean }>) => {
    if (!sel) return;
    const m = await attempt(() => call('mem.update', { id: sel.id, ...patch }));
    if (m) { setSel(m); setItems((xs) => xs.map((x) => (x.id === m.id ? m : x))); }
  };

  if (!workspace) return <Empty title="Open a workspace to read its Grimoire" />;
  return (
    <div className="flex h-full">
      <aside className="flex w-[340px] shrink-0 flex-col border-r hairline bg-void/50">
        <div className="space-y-2 border-b hairline p-3">
          <div className="flex items-center justify-between">
            <h1 className="rite text-sm text-violet-pale glow-text">The Grimoire</h1>
            <Button size="sm" variant="quiet" onClick={() => setCreating(true)}><Plus size={12} /> Note</Button>
          </div>
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search memory…" disabled={filter === 'archive'} />
          <div className="overflow-x-auto"><Tabs value={filter} onChange={(f) => { setFilter(f); setSel(null); setConv(null); }} items={[{ id: 'all', label: 'All' }, { id: 'semantic', label: 'Knowledge' }, { id: 'learner', label: 'Learner' }, { id: 'procedural', label: 'Procedural' }, { id: 'archive', label: 'Sessions' }]} /></div>
        </div>
        <ul className="min-h-0 flex-1 overflow-auto p-1.5">
          {filter === 'archive' ? convs.map((c) => (
            <li key={c.id}><button onClick={async () => setConv({ c, m: await call('conv.messages', { id: c.id }) })} className={`w-full rounded-md px-3 py-2 text-left ${conv?.c.id === c.id ? 'bg-violet-deep/20' : 'hover:bg-surface'}`}>
              <div className="truncate text-[13px]">{c.title}</div><div className="text-[11px] text-muted">{c.mode} · {fmtAgo(c.updatedAt)}{c.memoryEnabled ? '' : ' · memory off'}</div>
            </button></li>
          )) : items.map((m) => (
            <li key={m.id}><button onClick={() => { setSel(m); setEdit(null); }} className={`w-full rounded-md px-3 py-2 text-left ${sel?.id === m.id ? 'bg-violet-deep/20 shadow-[inset_0_0_0_1px_#5522A8]' : 'hover:bg-surface'}`}>
              <div className="flex items-center gap-1.5">{m.pinned && <Pin size={11} className="text-violet-spectral" />}<span className="truncate text-[13px]">{m.title}</span></div>
              <div className="mt-0.5 flex items-center gap-1.5 text-[10.5px] text-muted">
                <span>{m.type}</span>·<span>{fmtAgo(m.updatedAt)}</span>{m.stale && <Badge tone="warn">stale</Badge>}{m.sources.length > 0 && <span>{m.sources.length} source(s)</span>}
              </div>
            </button></li>
          ))}
          {filter !== 'archive' && !items.length && <li className="p-6 text-center text-xs text-muted">Nothing inscribed yet. Save an answer from any conversation with the bookmark icon.</li>}
        </ul>
        <div className="flex gap-1.5 border-t hairline p-2">
          <Button size="sm" onClick={async () => { const r = await call('mem.export', { workspaceId: workspace.id }); if (r.path) toast(`Exported to ${r.path} (no credentials included).`, 'success'); }}><Download size={12} /> Export</Button>
          <div className="flex-1" />
          <Button size="sm" variant="danger" onClick={() => setConfirmReset(true)}>Reset context</Button>
        </div>
      </aside>

      <section className="min-w-0 flex-1 overflow-auto">
        {conv ? (
          <div className="mx-auto max-w-3xl px-10 py-10">
            <h2 className="script text-3xl text-violet-pale">{conv.c.title}</h2>
            <p className="mt-1 text-xs text-muted">{new Date(conv.c.createdAt).toLocaleString()} · {conv.m.length} messages</p>
            <Button size="sm" className="mt-3" onClick={() => { setConversation(conv.c.id); go('crypt'); }}>Continue this conversation</Button>
            <div className="mt-6 space-y-5">{conv.m.map((m) => <div key={m.id} className={m.role === 'user' ? 'rounded-md bg-surface p-3 text-[13px] shadow-rim' : ''}>{m.role === 'user' ? m.content : <Markdown text={m.content} citations={m.citations} onCite={(r) => openSource({ relPath: r.relPath, line: r.startLine, endLine: r.endLine, page: r.page })} />}</div>)}</div>
          </div>
        ) : sel ? (
          <motion.article key={sel.id} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="mx-auto max-w-3xl px-10 py-10">
            <div className="flex items-start gap-3">
              <div className="min-w-0 flex-1">
                {edit ? <Input value={edit.title} onChange={(e) => setEdit({ ...edit, title: e.target.value })} className="!h-10 !text-xl" /> : <h2 className="script text-3xl leading-tight text-violet-pale">{sel.title}</h2>}
                <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[11px] text-muted">
                  <Badge>{sel.type}</Badge>
                  <Badge tone={sel.verification === 'verified' ? 'ok' : sel.verification === 'contradicted' ? 'bad' : 'muted'}>{sel.verification.replace('_', ' ')}</Badge>
                  {sel.stale && <Badge tone="warn" title="A cited source changed after this was saved">stale — sources changed</Badge>}
                  <span>by {agents.find((a) => a.id === sel.agentId)?.name ?? 'you'}</span>
                  {sel.provenance?.model && <span>· {sel.provenance.model}</span>}
                  <span>· saved {new Date(sel.createdAt).toLocaleString()}</span>
                </div>
              </div>
              <div className="flex gap-1">
                <Button size="sm" variant="quiet" title={sel.pinned ? 'Unpin' : 'Pin'} onClick={() => void update({ pinned: !sel.pinned })}>{sel.pinned ? <PinOff size={13} /> : <Pin size={13} />}</Button>
                <Button size="sm" variant="quiet" title="Edit" onClick={() => setEdit(edit ? null : { title: sel.title, content: sel.content })}><Edit3 size={13} /></Button>
                <Button size="sm" variant="quiet" title="Delete" onClick={async () => { if (confirm('Delete this memory?')) { await call('mem.delete', { id: sel.id }); setSel(null); void load(); } }}><Trash2 size={13} /></Button>
              </div>
            </div>
            <div className="ornament mt-6 border-t hairline pt-6">
              {edit ? (
                <div className="space-y-2">
                  <Textarea rows={18} value={edit.content} onChange={(e) => setEdit({ ...edit, content: e.target.value })} className="font-mono text-[12.5px]" />
                  <div className="flex justify-end gap-2"><Button onClick={() => setEdit(null)}>Cancel</Button><Button variant="primary" onClick={async () => { await update(edit); setEdit(null); }}>Save</Button></div>
                </div>
              ) : <Markdown text={sel.content} onCite={(r) => openSource({ relPath: r.relPath, line: r.startLine, endLine: r.endLine, page: r.page })} />}
            </div>
            {sel.sources.length > 0 && (
              <div className="mt-8">
                <h4 className="rite mb-2 text-[10px] text-muted">Sources</h4>
                <div className="flex flex-wrap gap-1.5">{sel.sources.map((s, i) => <button key={i} className="cite" onClick={() => openSource({ relPath: s.relPath, line: s.startLine, endLine: s.endLine, page: s.page })}>{s.relPath}{s.startLine ? `:${s.startLine}-${s.endLine}` : ''}</button>)}</div>
              </div>
            )}
            <div className="mt-8 rounded-lg bg-void p-3 shadow-rim">
              <Toggle checked={sel.shareExternal} onChange={(v) => void update({ shareExternal: v })} label={<span className="text-[12.5px]"><Share2 size={12} className="mr-1 inline" />Share with external runtimes (Hermes, external agents)</span>} />
              <p className="mt-1 text-[11px] text-muted">Off by default. External runtimes only see memories you mark here, and only within this workspace.</p>
            </div>
          </motion.article>
        ) : <Empty title="Choose a page of the Grimoire">Saved explanations, notes and sessions live here, scoped to this workspace. Stale entries are flagged when their sources change.</Empty>}
      </section>

      <Modal open={creating} onClose={() => setCreating(false)} title="Inscribe a note">
        <div className="space-y-3">
          <Input placeholder="Title" value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} />
          <Textarea rows={8} placeholder="Markdown, maths with $…$" value={draft.content} onChange={(e) => setDraft({ ...draft, content: e.target.value })} />
          <select value={draft.type} onChange={(e) => setDraft({ ...draft, type: e.target.value as MemoryType })} className="h-8 rounded-md bg-void px-2 text-xs shadow-rim"><option value="semantic">Knowledge</option><option value="learner">Learner</option><option value="procedural">Procedural</option></select>
          <div className="flex justify-end gap-2"><Button onClick={() => setCreating(false)}>Cancel</Button><Button variant="primary" disabled={!draft.title || !draft.content} onClick={async () => { const m = await attempt(() => call('mem.save', { workspaceId: workspace.id, ...draft }), 'Inscribed.'); if (m) { setCreating(false); setDraft({ title: '', content: '', type: 'semantic' }); setSel(m); void load(); } }}>Save</Button></div>
        </div>
      </Modal>
      <Modal open={confirmReset} onClose={() => setConfirmReset(false)} title="Reset workspace context">
        <p className="text-[13px]">This permanently deletes every memory, cached explanation and conversation in <b>{workspace.name}</b>. The file index and your files stay. Export first if you want a copy.</p>
        <div className="mt-4 flex justify-end gap-2"><Button onClick={() => setConfirmReset(false)}>Keep everything</Button><Button variant="danger" onClick={async () => { await attempt(() => call('mem.reset', { workspaceId: workspace.id, confirm: true }), 'Workspace context reset.'); setConfirmReset(false); setSel(null); void load(); }}>Reset</Button></div>
      </Modal>
    </div>
  );
}
