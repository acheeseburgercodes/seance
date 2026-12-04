import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useRef, useState } from 'react';
import type { ScareId } from '@shared/horror/types';
import { useApp } from '../stores/app';
import { Footage, PhotoCrop, WatcherEyes, WatcherFace, WatcherSilhouette } from './art';
import { CROPS, MEDIA } from './media';
import { breath, droneLoop, heartbeat, knock, staticBurst, stinger, stopAll, whisper } from './audio';
import { useHorror } from './store';

/** Phase schedules in ms. Each scare is a small state machine driven by these timers. */
const TIMELINE: Record<ScareId, Array<[number, string]>> = {
  knock: [[0, 'dark'], [900, 'k1'], [2600, 'door'], [4200, 'hand'], [5600, 'slam'], [6400, 'eyes'], [7600, 'end']],
  reflection: [[0, 'dim'], [2400, 'mirror'], [4600, 'behind'], [6600, 'closer'], [7900, 'out'], [8350, 'face'], [9300, 'black'], [10100, 'end']],
  corridor: [[0, 'hall'], [2800, 'figure'], [4800, 'off1'], [5500, 'mid'], [7300, 'off2'], [7900, 'near'], [9000, 'off3'], [9350, 'face'], [10300, 'black'], [11000, 'end']],
  static: [[0, 'noise'], [1200, 'line1'], [3600, 'line2'], [5600, 'silence'], [6900, 'face'], [7900, 'black'], [8600, 'end']],
};

export function ScareOverlay() {
  const scare = useHorror((s) => s.scare);
  return <AnimatePresence>{scare && <Scare key={scare.id + String(scare.preview)} id={scare.id} />}</AnimatePresence>;
}

function Scare({ id }: { id: ScareId }) {
  const end = useHorror((s) => s.endScare);
  const prefs = useHorror((s) => s.state);
  const reduced = useApp((s) => !!s.settings?.reducedMotion);
  const [phase, setPhase] = useState(TIMELINE[id][0]![1]);
  const flashing = !!prefs?.flashing && !reduced;
  const stopStatic = useRef<() => void>(() => undefined);

  useEffect(() => {
    const timers = TIMELINE[id].map(([t, p]) => setTimeout(() => setPhase(p), t));
    const dismiss = (e: Event) => { e.preventDefault(); e.stopPropagation(); end(); };
    window.addEventListener('keydown', dismiss, true);
    return () => { timers.forEach(clearTimeout); window.removeEventListener('keydown', dismiss, true); stopAll(); stopStatic.current(); };
  }, [id, end]);

  // Sound design per phase. Audio functions are no-ops unless audio is enabled.
  useEffect(() => {
    if (phase === 'end') { end(); return; }
    switch (`${id}:${phase}`) {
      case 'knock:dark': droneLoop(0.6); break;
      case 'knock:k1': knock(-0.9, 0); knock(-0.2, 0.7); knock(0.7, 1.4); break;
      case 'knock:slam': knock(0.9, 0); knock(0.9, 0.04); break;
      case 'reflection:dim': droneLoop(0.8); breath(7, 0.4); break;
      case 'reflection:behind': heartbeat(6, 64); break;
      case 'reflection:face': case 'corridor:face': case 'static:face': stopAll(); stinger(); break;
      case 'corridor:hall': droneLoop(0.7); break;
      case 'corridor:figure': whisper(3); break;
      case 'corridor:near': breath(2, -0.2); break;
      case 'static:noise': stopStatic.current = staticBurst(6, 0.12); break;
      case 'static:silence': stopStatic.current(); break;
      default: break;
    }
  }, [phase, id, end]);

  const lightsOff = phase.startsWith('off') || phase === 'out' || phase === 'black' || phase === 'silence' || phase === 'slam';
  return (
    <motion.div role="alertdialog" aria-label="Haunting: press any key to dismiss" className="fixed inset-0 z-[300] cursor-none select-none overflow-hidden bg-black"
      initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, transition: { duration: 0.15 } }} transition={{ duration: id === 'knock' ? 1.2 : 2 }}
      onPointerDown={(e) => { e.preventDefault(); end(); }}>
      {id === 'knock' && <KnockScene phase={phase} />}
      {id === 'reflection' && <ReflectionScene phase={phase} reduced={reduced} />}
      {id === 'corridor' && <CorridorScene phase={phase} reduced={reduced} flashing={flashing} />}
      {id === 'static' && <StaticScene phase={phase} />}
      {phase === 'face' && <FaceLunge reduced={reduced} flashing={flashing} />}
      {lightsOff && <div className="absolute inset-0 bg-black" />}
      <div className="haunt-vignette pointer-events-none absolute inset-0" />
      <p className="absolute bottom-4 left-1/2 -translate-x-1/2 text-[10px] tracking-wide text-white/15">press any key</p>
    </motion.div>
  );
}

function FaceLunge({ reduced, flashing }: { reduced: boolean; flashing: boolean }) {
  return (
    <motion.div className={`absolute inset-0 ${reduced ? '' : 'haunt-shake'}`}
      initial={reduced ? { opacity: 0 } : { scale: 0.55, opacity: 0.2 }} animate={reduced ? { opacity: 0.85 } : { scale: 1.35, opacity: 1 }}
      transition={{ duration: reduced ? 0.6 : 0.22, ease: [0.2, 0.9, 0.3, 1] }}>
      <WatcherFace className="h-full w-full" distort={reduced ? 0.2 : 0.9} />
      {flashing && <motion.div className="absolute inset-0 bg-white mix-blend-overlay" animate={{ opacity: [0.6, 0, 0.4, 0] }} transition={{ duration: 0.3 }} />}
    </motion.div>
  );
}

/* Scenes are real photographs and footage (see media.ts), staged with camera moves, light and cuts. */

const darkPhoto = 'grayscale(0.7) brightness(0.32) contrast(1.25)';

function KnockScene({ phase }: { phase: string }) {
  // A real corridor of open doors. The knocking comes from the near door on the right; something stands in it.
  const lit = phase === 'k1' || phase === 'door' || phase === 'hand';
  return (
    <div className="absolute inset-0 bg-black">
      <motion.img src={MEDIA.corridor} alt="" className="absolute inset-0 h-full w-full object-cover" style={{ transformOrigin: '86% 55%' }}
        initial={{ scale: 1.05, filter: 'grayscale(0.7) brightness(0.08) contrast(1.25)' }}
        animate={{ scale: phase === 'dark' || phase === 'k1' ? 1.25 : 2.1, filter: lit ? darkPhoto : 'grayscale(0.7) brightness(0.12) contrast(1.25)' }}
        transition={{ duration: phase === 'door' ? 2.6 : 1.4, ease: 'easeInOut' }} />
      {phase === 'hand' && (
        <motion.div className="absolute right-[6%] top-[14%]" initial={{ opacity: 0, x: 30 }} animate={{ opacity: 0.85, x: 0 }} transition={{ duration: 1.2 }}>
          <WatcherSilhouette height={window.innerHeight * 0.75} />
        </motion.div>
      )}
      {phase === 'eyes' && <motion.div className="absolute left-[32%] top-[38%]" initial={{ opacity: 0 }} animate={{ opacity: [0, 1, 1, 0] }} transition={{ duration: 1.1 }}><WatcherEyes size={260} /></motion.div>}
      <Footage src={MEDIA.tvNoise} className="absolute inset-0 h-full w-full object-cover opacity-[0.08] mix-blend-overlay" />
    </div>
  );
}

function ReflectionScene({ phase, reduced }: { phase: string; reduced: boolean }) {
  // The 1865 tintype. At first it is a woman in a chair; the camera slowly finds the man standing behind her.
  const view = {
    dim: { scale: 1, filter: 'sepia(0.4) brightness(0.15) contrast(1.1)' },
    mirror: { scale: 1, filter: 'sepia(0.4) brightness(0.55) contrast(1.1)' },
    behind: { scale: 1.7, filter: 'sepia(0.3) brightness(0.6) contrast(1.6)' },
    closer: { scale: 3, filter: 'grayscale(1) brightness(1.15) contrast(1.5)' },
    out: { scale: 3.2, filter: 'grayscale(1) brightness(0.05) contrast(1.5)' },
  }[phase] ?? { scale: 3.2, filter: 'grayscale(1) brightness(0) contrast(2)' };
  return (
    <div className="absolute inset-0 flex items-center justify-center bg-black">
      <div className="relative h-[86vh] overflow-hidden" style={{ aspectRatio: '1280 / 1823' }}>
        <motion.img src={MEDIA.tintype} alt="" className="absolute inset-0 h-full w-full object-cover" style={{ transformOrigin: '76% 42%' }}
          initial={false} animate={view} transition={{ duration: reduced ? 0 : phase === 'mirror' ? 2.2 : 2, ease: 'easeInOut' }} />
      </div>
    </div>
  );
}

function CorridorScene({ phase, reduced, flashing }: { phase: string; reduced: boolean; flashing: boolean }) {
  // The corridor again, further down. Each time the light dies she is closer.
  const fig = { figure: { s: 0.14, o: 0.6 }, off1: { s: 0.14, o: 0.6 }, mid: { s: 0.36, o: 0.75 }, off2: { s: 0.36, o: 0.75 }, near: { s: 1, o: 0.9 }, off3: { s: 1, o: 0.9 } }[phase];
  return (
    <div className="absolute inset-0 overflow-hidden bg-black">
      <motion.img src={MEDIA.corridor} alt="" className={`absolute inset-0 h-full w-full object-cover ${flashing ? 'animate-flicker' : ''}`} style={{ transformOrigin: '50% 50%', filter: darkPhoto }}
        animate={{ scale: reduced ? 1.1 : [1.05, 1.3] }} transition={{ duration: 11, ease: 'linear' }} />
      {fig && (
        <div className="absolute inset-0 flex items-center justify-center pt-[6vh]">
          <motion.div initial={false} animate={{ scale: fig.s, opacity: fig.o }} transition={{ duration: 0 }}>
            <WatcherSilhouette height={window.innerHeight * 0.95} />
          </motion.div>
        </div>
      )}
      <Footage src={MEDIA.tvNoise} className="absolute inset-0 h-full w-full object-cover opacity-[0.08] mix-blend-overlay" />
    </div>
  );
}

function StaticScene({ phase }: { phase: string }) {
  // Real analogue TV noise. Behind it, faces from an 1888 spirit photograph surface and sink.
  const noise = phase !== 'silence' && phase !== 'face' && phase !== 'black';
  const lines = { line1: 'you keep opening rooms that are not yours', line2: 'she is standing behind your chair' } as Record<string, string>;
  return (
    <div className="absolute inset-0 bg-black">
      <motion.div className="absolute inset-0 flex justify-center mix-blend-screen" initial={{ opacity: 0 }} animate={{ opacity: phase === 'line2' ? 0.6 : phase === 'line1' ? 0.14 : 0 }} transition={{ duration: 1.6 }}>
        <PhotoCrop crop={CROPS.carringtonFaces} className="h-full" style={{ aspectRatio: '0.82', maskImage: 'radial-gradient(ellipse at 50% 45%, #000 40%, transparent 72%)' }}
          imgStyle={{ filter: 'grayscale(1) contrast(1.6) brightness(0.8)' }} />
      </motion.div>
      {noise && <Footage src={MEDIA.tvNoise} className="absolute inset-0 h-full w-full scale-[1.45] object-cover opacity-70 mix-blend-screen" />}
      <AnimatePresence mode="wait">
        {lines[phase] && <motion.p key={phase} className="absolute inset-x-0 top-1/2 -translate-y-1/2 text-center font-mono text-[15px] tracking-[0.3em] text-[#d8d3c6] [text-shadow:0_0_12px_#000]" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.8 }}>{lines[phase]}</motion.p>}
      </AnimatePresence>
    </div>
  );
}
