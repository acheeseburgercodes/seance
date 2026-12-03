import { clsx } from 'clsx';
import { AnimatePresence, motion } from 'motion/react';
import { BookOpen, Brain, Cable, Castle, FlaskConical, GraduationCap, Hourglass, Network, Settings, Sparkles, Swords, Users } from 'lucide-react';
import type { ReactNode } from 'react';
import { EssenceMeter } from '../components/EssenceMeter';
import { Kbd } from '../components/ui';
import { useApp, type Page } from '../stores/app';

const NAV: Array<{ id: Page; label: string; icon: typeof Castle; needsWs?: boolean }> = [
  { id: 'threshold', label: 'Threshold', icon: Castle },
  { id: 'crypt', label: 'Crypt', icon: BookOpen, needsWs: true },
  { id: 'ritual', label: 'Ritual Chamber', icon: Sparkles, needsWs: true },
  { id: 'soulmap', label: 'Soul Map', icon: Network, needsWs: true },
  { id: 'grimoire', label: 'Grimoire', icon: Brain, needsWs: true },
  { id: 'athenaeum', label: 'Athenaeum', icon: GraduationCap, needsWs: true },
  { id: 'trial', label: 'Trial of the Spirits', icon: Swords, needsWs: true },
  { id: 'resurrection', label: 'Resurrection', icon: Hourglass, needsWs: true },
  { id: 'coven', label: 'The Coven', icon: Users },
  { id: 'forge', label: 'Summoning Forge', icon: FlaskConical },
  { id: 'gateway', label: 'Gateway', icon: Cable },
  { id: 'settings', label: 'Settings', icon: Settings },
];

export function Shell({ children }: { children: ReactNode }) {
  const { page, go, workspace, workspaces, openWorkspace, setPalette, index, toasts, dismiss } = useApp();
  const idx = workspace ? index[workspace.id] : undefined;
  const indexing = idx && (idx.state === 'scanning' || idx.state === 'indexing' || idx.state === 'paused');
  return (
    <div className="relative z-10 flex h-full">
      <nav className="flex w-[58px] shrink-0 flex-col items-center gap-1 border-r hairline bg-void/80 py-3" aria-label="Main navigation">
        <button onClick={() => go('threshold')} className="mb-3 flex h-9 w-9 items-center justify-center" aria-label="SÉANCE home">
          <svg viewBox="0 0 32 32" width="26" height="26" fill="none" stroke="#A779FF" strokeWidth="1.3"><path d="M16 3 L28 24 H4 Z" /><path d="M16 29 L4 8 H28 Z" strokeOpacity=".6" /><circle cx="16" cy="16" r="4" /></svg>
        </button>
        {NAV.map((n) => {
          const disabled = n.needsWs && !workspace;
          const Icon = n.icon;
          return (
            <button key={n.id} disabled={disabled} onClick={() => go(n.id)} aria-label={n.label} aria-current={page === n.id ? 'page' : undefined}
              className={clsx('group relative flex h-10 w-10 items-center justify-center rounded-lg transition-colors disabled:opacity-25', page === n.id ? 'text-violet-pale' : 'text-muted hover:text-moon')}>
              {page === n.id && <motion.span layoutId="nav-active" className="absolute inset-0 rounded-lg bg-violet-deep/20 shadow-[inset_0_0_0_1px_#5522A8]" transition={{ duration: 0.2 }} />}
              <Icon size={17} strokeWidth={1.6} className="relative" />
              <span className="pointer-events-none absolute left-12 z-50 whitespace-nowrap rounded bg-surface px-2 py-1 text-[11px] text-moon opacity-0 shadow-rim transition-opacity group-hover:opacity-100">{n.label}</span>
            </button>
          );
        })}
      </nav>
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-11 shrink-0 items-center gap-3 border-b hairline bg-void/70 px-4 backdrop-blur-sm">
          <span className="rite text-[11px] text-violet-pale glow-text">Séance</span>
          <span className="text-rim">/</span>
          <select aria-label="Workspace" value={workspace?.id ?? ''} onChange={(e) => e.target.value && void openWorkspace(e.target.value)}
            className="h-7 max-w-[260px] rounded-md bg-transparent px-1 text-[13px] text-moon hover:bg-surface focus:outline-none">
            <option value="">No workspace</option>
            {workspaces.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
          </select>
          {indexing && idx && (
            <span className="flex items-center gap-2 text-[11px] text-muted">
              <span className="h-1.5 w-1.5 animate-breathe rounded-full bg-violet-spectral" />
              {idx.stage} · {idx.processed}/{idx.discovered}
            </span>
          )}
          <div className="flex-1" />
          <button onClick={() => setPalette(true)} className="flex h-7 items-center gap-2 rounded-md bg-surface/60 px-2.5 text-[12px] text-muted shadow-rim hover:text-moon">
            Invoke… <Kbd>Ctrl K</Kbd>
          </button>
          <EssenceMeter compact />
        </header>
        <main className="relative min-h-0 flex-1">{children}</main>
      </div>
      <div className="pointer-events-none fixed bottom-4 right-4 z-[70] flex w-[360px] flex-col gap-2" aria-live="polite">
        <AnimatePresence>
          {toasts.map((t) => (
            <motion.div key={t.id} layout initial={{ opacity: 0, x: 16 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 16 }}
              className={clsx('panel pointer-events-auto cursor-pointer px-3.5 py-2.5 text-[12.5px] leading-snug', t.kind === 'error' && 'shadow-[inset_0_0_0_1px_#5a2230]', t.kind === 'success' && 'shadow-[inset_0_0_0_1px_#1f4a39]')}
              onClick={() => dismiss(t.id)}>
              <span className={clsx(t.kind === 'error' ? 'text-bad' : t.kind === 'success' ? 'text-ok' : 'text-violet-pale')}>{t.kind === 'error' ? '✕ ' : '✦ '}</span>{t.text}
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
    </div>
  );
}
