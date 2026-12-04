import { clsx } from 'clsx';
import { AnimatePresence, motion } from 'motion/react';
import { BookOpen, Brain, Cable, ChevronsLeft, ChevronsRight, FlaskConical, GraduationCap, History, Home, Network, Search, Settings, Sparkles, Swords, Users } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { BrandMark } from '../components/BrandMark';
import { EssenceMeter } from '../components/EssenceMeter';
import { Kbd } from '../components/ui';
import { Reliquary } from '../horror/Traces';
import { useApp, type Page } from '../stores/app';

type NavItem = { id: Page; label: string; icon: typeof Home; needsWs?: boolean };
const GROUPS: Array<{ title: string | null; items: NavItem[] }> = [
  { title: null, items: [{ id: 'threshold', label: 'Threshold', icon: Home }] },
  { title: 'Workspace', items: [
    { id: 'crypt', label: 'Crypt', icon: BookOpen, needsWs: true },
    { id: 'ritual', label: 'Ritual Chamber', icon: Sparkles, needsWs: true },
    { id: 'soulmap', label: 'Soul Map', icon: Network, needsWs: true },
    { id: 'grimoire', label: 'Grimoire', icon: Brain, needsWs: true },
    { id: 'resurrection', label: 'Resurrection', icon: History, needsWs: true },
  ] },
  { title: 'Learn', items: [
    { id: 'athenaeum', label: 'Athenaeum', icon: GraduationCap, needsWs: true },
    { id: 'trial', label: 'Trial of the Spirits', icon: Swords, needsWs: true },
  ] },
  { title: 'Intelligence', items: [
    { id: 'coven', label: 'The Coven', icon: Users },
    { id: 'forge', label: 'Summoning Forge', icon: FlaskConical },
    { id: 'gateway', label: 'Gateway', icon: Cable },
  ] },
];
const LABEL: Partial<Record<Page, string>> = { room13: 'Room XIII', settings: 'Settings', ...Object.fromEntries(GROUPS.flatMap((g) => g.items).map((i) => [i.id, i.label])) };

export function Shell({ children }: { children: ReactNode }) {
  const { page, go, workspace, workspaces, openWorkspace, setPalette, index, toasts, dismiss } = useApp();
  const [collapsed, setCollapsed] = useState(false);
  const idx = workspace ? index[workspace.id] : undefined;
  const indexing = idx && (idx.state === 'scanning' || idx.state === 'indexing' || idx.state === 'paused');

  const item = (n: NavItem | { id: Page; label: string; icon: typeof Home; needsWs?: boolean }) => {
    const disabled = n.needsWs && !workspace;
    const Icon = n.icon;
    const on = page === n.id;
    return (
      <button key={n.id} disabled={disabled} onClick={() => go(n.id)} aria-label={collapsed ? n.label : undefined} aria-current={on ? 'page' : undefined} title={collapsed ? n.label : undefined}
        className={clsx('relative flex h-8 w-full items-center gap-2.5 rounded-md px-2.5 text-[13px] transition-colors disabled:opacity-30', on ? 'text-moon' : 'text-muted hover:bg-surface/70 hover:text-moon', collapsed && 'justify-center px-0')}>
        {on && <motion.span layoutId="nav-active" className="absolute inset-0 rounded-md bg-surface shadow-rim" transition={{ duration: 0.16 }} />}
        <Icon size={15} strokeWidth={1.7} className={clsx('relative shrink-0', on && 'text-violet-spectral')} />
        {!collapsed && <span className="relative truncate">{n.label}</span>}
      </button>
    );
  };

  return (
    <div className="relative z-10 flex h-full">
      <nav className={clsx('flex shrink-0 flex-col border-r hairline bg-void transition-[width] duration-200', collapsed ? 'w-[52px]' : 'w-[216px]')} aria-label="Main navigation">
        <div className={clsx('flex h-12 items-center gap-2 px-3', collapsed && 'justify-center px-0')}>
          <button onClick={() => go('threshold')} aria-label="SÉANCE home" className="flex items-center gap-2">
            <BrandMark size={18} />
            {!collapsed && <span className="text-[13.5px] font-semibold tracking-tight text-moon">séance</span>}
          </button>
        </div>
        {!collapsed && (
          <div className="px-2 pb-2">
            <select aria-label="Workspace" value={workspace?.id ?? ''} onChange={(e) => e.target.value && void openWorkspace(e.target.value)}
              className="h-8 w-full truncate rounded-md bg-surface px-2 text-[12.5px] text-moon shadow-rim focus:outline-none">
              <option value="">No workspace</option>
              {workspaces.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
            </select>
            <button onClick={() => setPalette(true)} className="mt-1.5 flex h-8 w-full items-center gap-2 rounded-md px-2.5 text-[12.5px] text-muted hover:bg-surface hover:text-moon">
              <Search size={14} /> Search or invoke <span className="ml-auto"><Kbd>Ctrl K</Kbd></span>
            </button>
          </div>
        )}
        <div className="min-h-0 flex-1 space-y-3 overflow-auto px-2 py-1">
          {GROUPS.map((g) => (
            <div key={g.title ?? 'top'} className="space-y-0.5">
              {g.title && !collapsed && <div className="px-2.5 pb-1 pt-1 text-[10.5px] font-medium text-faint">{g.title}</div>}
              {g.items.map(item)}
            </div>
          ))}
        </div>
        {!collapsed && <Reliquary />}
        <div className="space-y-0.5 border-t hairline px-2 py-2">
          {item({ id: 'settings', label: 'Settings', icon: Settings })}
          <button onClick={() => setCollapsed((c) => !c)} aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'} className={clsx('flex h-8 w-full items-center gap-2.5 rounded-md px-2.5 text-[12.5px] text-faint hover:text-moon', collapsed && 'justify-center px-0')}>
            {collapsed ? <ChevronsRight size={15} /> : <><ChevronsLeft size={15} /> Collapse</>}
          </button>
        </div>
      </nav>
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-12 shrink-0 items-center gap-2 border-b hairline bg-abyss px-4">
          <span className="text-[12.5px] text-faint">{workspace?.name ?? 'No workspace'}</span>
          <span className="text-faint">/</span>
          <span className="text-[12.5px] font-medium text-moon">{LABEL[page] ?? page}</span>
          {indexing && idx && (
            <span className="ml-3 flex items-center gap-2 text-[11.5px] text-muted">
              <span className="h-1.5 w-1.5 animate-breathe rounded-full bg-violet-spectral" />
              {idx.stage} · {idx.processed}/{idx.discovered}
            </span>
          )}
          <div className="flex-1" />
          <EssenceMeter compact />
        </header>
        <main className="relative min-h-0 flex-1">{children}</main>
      </div>
      <div className="pointer-events-none fixed bottom-4 right-4 z-[70] flex w-[360px] flex-col gap-2" aria-live="polite">
        <AnimatePresence>
          {toasts.map((t) => (
            <motion.div key={t.id} layout initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 8 }}
              className="pointer-events-auto cursor-pointer rounded-lg bg-surface px-3.5 py-2.5 text-[12.5px] leading-snug shadow-[inset_0_0_0_1px_#26262b,0_12px_32px_-12px_rgba(0,0,0,0.8)]"
              onClick={() => dismiss(t.id)}>
              <span className={clsx('mr-1.5 inline-block h-1.5 w-1.5 rounded-full align-middle', t.kind === 'error' ? 'bg-bad' : t.kind === 'success' ? 'bg-ok' : 'bg-violet-spectral')} />{t.text}
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
    </div>
  );
}
