import { AnimatePresence, motion } from 'motion/react';
import { Search } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { call } from '../lib/api';
import { attempt, useApp, type Page } from '../stores/app';
import { useExec } from '../stores/executions';
import { Glyph } from './Sigil';

interface Command { id: string; label: string; hint?: string; group: string; run: () => void | Promise<void> }

/** The Invocation: global command palette (Ctrl+K). */
export function CommandPalette() {
  const { paletteOpen, setPalette, go, workspace, workspaces, agents, openWorkspace, openSource, editAgent } = useApp();
  const latest = useExec((s) => (s.latest ? s.byId[s.latest] : null));
  const [q, setQ] = useState('');
  const [i, setI] = useState(0);
  const [files, setFiles] = useState<string[]>([]);

  useEffect(() => {
    if (!paletteOpen) { setQ(''); setI(0); return; }
    if (workspace) void call('files.list', { workspaceId: workspace.id }).then((f) => setFiles(f.filter((x) => x.status === 'indexed').map((x) => x.relPath))).catch(() => setFiles([]));
  }, [paletteOpen, workspace]);

  const commands = useMemo<Command[]>(() => {
    const nav = (page: Page, label: string, hint?: string): Command => ({ id: `go-${page}`, label, hint, group: 'Navigate', run: () => go(page) });
    const list: Command[] = [
      nav('threshold', 'Return to the Threshold', 'Workspaces'),
      nav('crypt', 'Open the Crypt', 'Explore files'),
      nav('ritual', 'Enter the Ritual Chamber', 'Multi-agent'),
      nav('soulmap', 'Open Soul Map'),
      nav('grimoire', 'Search memory', 'The Grimoire'),
      nav('athenaeum', 'Resume learning', 'The Athenaeum'),
      nav('trial', 'Generate quiz', 'Trial of the Spirits'),
      nav('resurrection', 'Resurrection', 'What changed'),
      nav('coven', 'Change agent', 'The Coven'),
      nav('gateway', 'Change model', 'The Gateway'),
      nav('settings', 'Settings'),
      { id: 'forge-new', label: 'Create custom agent', group: 'Agents', run: () => editAgent(null) },
      { id: 'ritual-new', label: 'Create custom ritual', group: 'Agents', run: () => { go('ritual'); window.dispatchEvent(new CustomEvent('seance:ritual-builder')); } },
      { id: 'open-project', label: 'Open project folder', group: 'Workspace', run: async () => {
        const p = await call('ws.pickFolder');
        if (!p) return;
        const ws = await attempt(() => call('ws.create', { name: p.split(/[\\/]/).pop() ?? 'Project', type: 'code', rootPath: p }));
        if (ws) await openWorkspace(ws.id, 'crypt');
      } },
      { id: 'explain-sel', label: 'Explain selection', hint: 'In the Crypt', group: 'Ask', run: () => { go('crypt'); window.dispatchEvent(new CustomEvent('seance:explain-selection')); } },
    ];
    if (latest && latest.status === 'running') list.unshift({ id: 'cancel', label: 'Cancel current task', hint: latest.request.slice(0, 40), group: 'Ask', run: () => void call('exec.cancel', { id: latest.id }) });
    for (const a of agents.filter((x) => x.enabled)) list.push({ id: `summon-${a.id}`, label: `Summon ${a.name.replace(/^The /, '')}`, hint: a.title, group: 'Summon', run: () => { go('crypt'); window.dispatchEvent(new CustomEvent('seance:summon', { detail: a.id })); } });
    for (const w of workspaces) list.push({ id: `ws-${w.id}`, label: `Switch workspace: ${w.name}`, hint: w.type, group: 'Workspace', run: () => openWorkspace(w.id) });
    if (q.length > 1) for (const f of files.filter((x) => x.toLowerCase().includes(q.toLowerCase())).slice(0, 12)) list.push({ id: `file-${f}`, label: f, group: 'Files', run: () => openSource({ relPath: f }) });
    return list;
  }, [agents, workspaces, files, q, latest, go, openWorkspace, openSource, editAgent]);

  const filtered = useMemo(() => {
    const t = q.toLowerCase().trim();
    if (!t) return commands.slice(0, 40);
    return commands.map((c) => ({ c, s: score(`${c.label} ${c.hint ?? ''} ${c.group}`.toLowerCase(), t) })).filter((x) => x.s > 0).sort((a, b) => b.s - a.s).map((x) => x.c).slice(0, 40);
  }, [commands, q]);

  const run = (c: Command | undefined) => { if (!c) return; setPalette(false); void c.run(); };

  return (
    <AnimatePresence>
      {paletteOpen && (
        <motion.div className="fixed inset-0 z-[60] flex items-start justify-center bg-black/60 pt-[14vh]" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onMouseDown={() => setPalette(false)}>
          <motion.div className="panel ornament w-[620px] overflow-hidden" initial={{ y: -10, scale: 0.98, opacity: 0 }} animate={{ y: 0, scale: 1, opacity: 1 }} exit={{ y: -6, opacity: 0 }} transition={{ duration: 0.16 }} onMouseDown={(e) => e.stopPropagation()} role="dialog" aria-label="Command palette">
            <div className="flex items-center gap-2 border-b hairline px-4">
              <Search size={15} className="text-violet-spectral" />
              <input autoFocus value={q} onChange={(e) => { setQ(e.target.value); setI(0); }} placeholder="Invoke a command, summon an entity, open a file…"
                className="h-12 flex-1 bg-transparent text-sm text-moon placeholder:text-muted/70 focus:outline-none"
                onKeyDown={(e) => {
                  if (e.key === 'ArrowDown') { e.preventDefault(); setI((x) => Math.min(filtered.length - 1, x + 1)); }
                  if (e.key === 'ArrowUp') { e.preventDefault(); setI((x) => Math.max(0, x - 1)); }
                  if (e.key === 'Enter') run(filtered[i]);
                  if (e.key === 'Escape') setPalette(false);
                }} aria-activedescendant={filtered[i]?.id} />
            </div>
            <ul className="max-h-[52vh] overflow-auto py-1.5" role="listbox">
              {filtered.map((c, idx) => (
                <li key={c.id} id={c.id} role="option" aria-selected={idx === i} onMouseEnter={() => setI(idx)} onClick={() => run(c)}
                  className={`mx-1.5 flex cursor-pointer items-center gap-3 rounded-md px-3 py-2 ${idx === i ? 'bg-violet-deep/25 shadow-[inset_0_0_0_1px_#5522A8]' : ''}`}>
                  <Glyph name={c.group === 'Summon' ? agents.find((a) => `summon-${a.id}` === c.id)?.avatar ?? 'star' : 'star'} size={14} color={idx === i ? '#D5BFFF' : '#5d4f70'} />
                  <span className="flex-1 truncate text-[13px]">{c.label}</span>
                  {c.hint && <span className="truncate text-[11px] text-muted">{c.hint}</span>}
                  <span className="w-20 text-right text-[10px] uppercase tracking-wider text-muted/60">{c.group}</span>
                </li>
              ))}
              {!filtered.length && <li className="px-4 py-6 text-center text-xs text-muted">Nothing answers to that name.</li>}
            </ul>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

function score(hay: string, needle: string): number {
  if (hay.includes(needle)) return 100 - hay.indexOf(needle);
  let j = 0;
  for (const ch of hay) if (ch === needle[j]) j++;
  return j === needle.length ? 10 : 0;
}
