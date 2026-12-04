import { AnimatePresence, motion } from 'motion/react';
import { lazy, Suspense, useEffect, useState } from 'react';
import { CommandPalette } from './components/CommandPalette';
import { Ambient, CursorParticles } from './effects/Ambient';
import { Startup } from './effects/Startup';
import { HorrorRoot } from './horror/HorrorRoot';
import { useHorror } from './horror/store';
import { Shell } from './layouts/Shell';
import { call, on } from './lib/api';
import { Threshold } from './pages/Threshold';
import { useApp, type Page } from './stores/app';
import { useExec } from './stores/executions';

const Crypt = lazy(() => import('./pages/Crypt'));
const RitualChamber = lazy(() => import('./pages/RitualChamber'));
const Coven = lazy(() => import('./pages/Coven'));
const Forge = lazy(() => import('./pages/Forge'));
const SoulMap = lazy(() => import('./pages/SoulMap'));
const Grimoire = lazy(() => import('./pages/Grimoire'));
const Athenaeum = lazy(() => import('./pages/Athenaeum'));
const Trial = lazy(() => import('./pages/Trial'));
const Resurrection = lazy(() => import('./pages/Resurrection'));
const Gateway = lazy(() => import('./pages/Gateway'));
const SettingsPage = lazy(() => import('./pages/Settings'));
const RoomXIII = lazy(() => import('./pages/RoomXIII'));

const PAGES: Record<Page, React.ComponentType> = {
  threshold: Threshold, crypt: Crypt, ritual: RitualChamber, coven: Coven, forge: Forge, soulmap: SoulMap, grimoire: Grimoire,
  athenaeum: Athenaeum, trial: Trial, resurrection: Resurrection, gateway: Gateway, settings: SettingsPage, room13: RoomXIII,
};

export function App() {
  const { page, settings, refresh, setIndex, toast, setPalette, updateSettings, workspace } = useApp();
  const apply = useExec((s) => s.apply);
  const consented = useHorror((s) => !!s.state?.consented);
  const atmosphere = useHorror((s) => !!s.state?.consented && s.state.level !== 'off');
  const [intro, setIntro] = useState<boolean | null>(null);

  useEffect(() => {
    void refresh().then(() => {
      const s = useApp.getState().settings;
      setIntro(!!s && !s.skipStartupCinematic && !s.startupCinematicSeen && !s.reducedMotion);
    });
    const offs = [
      on('exec.event', apply),
      on('index.progress', (p) => {
        setIndex(p);
        if (p.state === 'done' && p.finishedAt && p.startedAt && p.processed > 0) toast(`Indexed ${p.indexed} files${p.unsupported ? `, ${p.unsupported} unsupported` : ''}${p.errors ? `, ${p.errors} errors` : ''}.`, 'success');
        if (p.state === 'error') toast(`Indexing failed: ${p.message}`, 'error');
      }),
      on('files.changed', (c) => {
        if (c.workspaceId !== useApp.getState().workspace?.id) return;
        toast(`${c.relPaths.length} file(s) changed and were reindexed${c.staleMemories ? `; ${c.staleMemories} saved explanation(s) are now stale` : ''}.`);
        window.dispatchEvent(new CustomEvent('seance:files-changed', { detail: c }));
      }),
    ];
    const keys = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setPalette(!useApp.getState().paletteOpen); }
      if ((e.ctrlKey || e.metaKey) && e.key === '.') {
        const { latest, byId } = useExec.getState();
        if (latest && byId[latest]?.status === 'running') { e.preventDefault(); void call('exec.cancel', { id: latest }); }
      }
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'm' && useApp.getState().workspace) { e.preventDefault(); useApp.getState().go('soulmap'); }
    };
    window.addEventListener('keydown', keys);
    return () => { offs.forEach((o) => o()); window.removeEventListener('keydown', keys); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!settings) return;
    document.documentElement.style.setProperty('--fx', String(settings.reducedMotion ? 0 : settings.animationIntensity));
    document.documentElement.classList.toggle('reduced', settings.reducedMotion);
  }, [settings]);

  const Current = PAGES[page] ?? Threshold;
  const pageKey = `${page}:${workspace?.id ?? ''}`;
  return (
    <>
      {atmosphere && <Ambient />}
      <CursorParticles />
      <Shell>
        <AnimatePresence mode="wait">
          <motion.div key={pageKey} className="absolute inset-0" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: settings?.reducedMotion ? 0 : 0.18 }}>
            <Suspense fallback={<div className="flex h-full items-center justify-center text-xs text-muted">Summoning…</div>}>
              <Current />
            </Suspense>
          </motion.div>
        </AnimatePresence>
      </Shell>
      <CommandPalette />
      <HorrorRoot />
      <AnimatePresence>{intro && consented && <Startup onDone={() => { setIntro(false); void updateSettings({ startupCinematicSeen: true }); }} />}</AnimatePresence>
    </>
  );
}
