import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useRef } from 'react';
import { decideAmbient, decideScare, type DirectorContext } from '@shared/horror/director';
import { PAGE_MYSTERIES } from '@shared/horror/mysteries';
import { atmosphereEnabled, watcherStage } from '@shared/horror/types';
import { useApp } from '../stores/app';
import { useExec } from '../stores/executions';
import { WatcherEyes, WatcherSilhouette } from './art';
import { configureAudio, droneLoop, stopAll, whisper } from './audio';
import { Consent } from './Consent';
import { ScareOverlay } from './Scares';
import { useHorror } from './store';
import { Terminal } from './Terminal';

let lastInput = Date.now();

/** Live context for the Director, read from real app state but never written back. */
export function directorContext(): DirectorContext {
  const app = useApp.getState();
  const exec = useExec.getState();
  const active = document.activeElement as HTMLElement | null;
  const typing = !!active && (active.tagName === 'INPUT' || active.tagName === 'TEXTAREA' || active.isContentEditable || !!active.closest('.monaco-editor'));
  return {
    now: Date.now(),
    page: app.page,
    idleMs: Date.now() - lastInput,
    windowVisible: !document.hidden,
    executionRunning: Object.values(exec.byId).some((v) => v.status === 'running'),
    indexing: Object.values(app.index).some((p) => p.state === 'scanning' || p.state === 'indexing'),
    dialogOpen: !!document.querySelector('[role="dialog"]:not([data-horror]), [role="alertdialog"]:not([data-horror])'),
    typing,
    sessionScares: useHorror.getState().sessionScares,
    reducedMotion: !!app.settings?.reducedMotion,
  };
}

export function HorrorRoot() {
  const state = useHorror((s) => s.state);
  const load = useHorror((s) => s.load);
  const settings = useApp((s) => s.settings);

  useEffect(() => { void load(); }, [load]);

  useEffect(() => {
    const mark = () => { lastInput = Date.now(); };
    for (const e of ['mousemove', 'keydown', 'pointerdown', 'wheel']) window.addEventListener(e, mark, { passive: true });
    const key = (e: KeyboardEvent) => {
      const s = useHorror.getState();
      if ((e.ctrlKey || e.metaKey) && e.key === '`' && s.state && atmosphereEnabled(s.state) && s.state.level !== 'atmosphere') { e.preventDefault(); s.setTerminal(!s.terminalOpen); }
    };
    window.addEventListener('keydown', key);
    return () => { for (const e of ['mousemove', 'keydown', 'pointerdown', 'wheel']) window.removeEventListener(e, mark); window.removeEventListener('keydown', key); };
  }, []);

  useEffect(() => {
    configureAudio(!!state?.audio, state?.intensity ?? 0.7, !!state?.spatialAudio);
    if (state?.audio && state.level !== 'off' && watcherStage(state) >= 2) droneLoop(0.25 + watcherStage(state) * 0.08);
    return () => stopAll();
  }, [state?.audio, state?.intensity, state?.spatialAudio, state?.level, state && watcherStage(state)]); // eslint-disable-line react-hooks/exhaustive-deps

  // The Director loop: a pure decision every few seconds from live context.
  useEffect(() => {
    if (!state || !atmosphereEnabled(state) || settings?.lowPerformance) return;
    const t = setInterval(() => {
      const h = useHorror.getState();
      if (!h.state || h.scare) return;
      const c = directorContext();
      // Unprompted scares only when the user is actually looking at the window.
      const d = document.hasFocus() ? decideScare(h.state, c, Math.random) : ({ blocked: 'hidden' } as const);
      if ('scare' in d) { h.startScare(d.scare); return; }
      const a = decideAmbient(h.state, c, Math.random, h.lastAmbientAt);
      if (a) {
        h.setAmbient(a);
        if (a === 'whisper') whisper(2.5);
        setTimeout(() => useHorror.getState().setAmbient(null), 4500);
      }
    }, 5000);
    return () => clearInterval(t);
  }, [state?.level, state?.consented, settings?.lowPerformance]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <>
      <Consent />
      {state && atmosphereEnabled(state) && <AmbientLayer />}
      <ScareOverlay />
      <Terminal />
      <Journal />
    </>
  );
}

/** Ambient manifestations at the edges of the screen. Never captures input. */
function AmbientLayer() {
  const ambient = useHorror((s) => s.ambient);
  const state = useHorror((s) => s.state)!;
  const reduced = useApp((s) => !!s.settings?.reducedMotion);
  const stage = watcherStage(state);
  return (
    <div className="pointer-events-none fixed inset-0 z-[90]" aria-hidden data-horror>
      {/* a permanent faint vignette that deepens as she gets closer */}
      <div className="absolute inset-0" style={{ background: `radial-gradient(ellipse at center, transparent ${70 - stage * 6}%, rgba(0,0,0,${0.12 + stage * 0.07}) 100%)` }} />
      <AnimatePresence>
        {ambient?.kind === 'flicker' && <motion.div key={ambient.at} className="absolute inset-0 bg-black" initial={{ opacity: 0 }} animate={{ opacity: state.flashing ? [0, 0.5, 0.1, 0.45, 0] : [0, 0.22, 0] }} transition={{ duration: state.flashing ? 0.5 : 1.6 }} />}
        {ambient?.kind === 'shadow' && !reduced && (
          <motion.div key={ambient.at} className="absolute bottom-0 h-[70vh] opacity-50 blur-[2px]" initial={{ right: '-12vw' }} animate={{ right: '106vw' }} transition={{ duration: 3.8, ease: 'linear' }}>
            <WatcherSilhouette height={window.innerHeight * 0.7} />
          </motion.div>
        )}
        {ambient?.kind === 'eyes' && (
          <motion.div key={ambient.at} className="absolute bottom-[6vh] left-[3vw]" initial={{ opacity: 0 }} animate={{ opacity: [0, 0.7, 0.7, 0] }} transition={{ duration: 4 }}><WatcherEyes size={56} /></motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function Journal() {
  const j = useHorror((s) => s.journal);
  const close = useHorror((s) => s.closeJournal);
  const state = useHorror((s) => s.state);
  const ref = useRef<HTMLButtonElement>(null);
  useEffect(() => { if (j) ref.current?.focus(); }, [j]);
  const count = state ? PAGE_MYSTERIES.filter((m) => state.solved[m.id]).length : 0;
  return (
    <AnimatePresence>
      {j && (
        <motion.div className="fixed inset-0 z-[140] flex items-center justify-center bg-black/80" role="dialog" aria-label={`Journal page ${j.mystery.numeral}`} data-horror
          initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={close} onKeyDown={(e) => e.key === 'Escape' && close()}>
          <motion.div className="relative w-[460px] bg-[#d9d1bd] px-9 py-8 text-[#2a241b] shadow-[0_30px_80px_rgba(0,0,0,0.9)]" style={{ transform: 'rotate(-1deg)' }}
            initial={{ y: 20, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ duration: 0.5 }} onClick={(e) => e.stopPropagation()}>
            <div className="flex items-baseline justify-between text-[11px] text-[#6b6050]"><span>Page {j.mystery.numeral}</span>{j.mystery.letter && <span>fragment {count} of 12 · “{j.mystery.letter}”</span>}</div>
            <p className="mt-4 text-[15px] italic leading-[1.7]">{j.mystery.journal}</p>
            <div className="mt-6 flex justify-between text-[11px] text-[#6b6050]">
              <span>{j.fresh ? 'You found a page.' : ''}</span>
              <button ref={ref} onClick={close} className="underline underline-offset-2 hover:text-[#2a241b]">put it down</button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
