import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useState } from 'react';
import { watcherStage } from '@shared/horror/types';
import { useApp } from '../../stores/app';
import { Footage, PhotoCrop, WatcherEyes, WatcherSilhouette } from '../art';
import { knock, rainLoop, stopAll, whisper } from '../audio';
import { MEDIA } from '../media';
import { useHorror } from '../store';

/**
 * The haunted study, composited from real footage and photographs: rain on a night window, a candle,
 * drifting fog, film grain from analogue TV noise, carved pumpkins and a spirit photograph on the wall.
 * Objects feed the campaign: knocking on the window (mystery I), the door to Room XIII, and the four carved
 * faces counted in mystery IX (three on the desk, one by the window).
 */
export function HauntedStudy({ onDoor }: { onDoor?: () => void }) {
  const state = useHorror((s) => s.state);
  const ambient = useHorror((s) => s.ambient);
  const solve = useHorror((s) => s.solve);
  const settings = useApp((s) => s.settings);
  const reduced = !!settings?.reducedMotion || !!settings?.lowPerformance;
  const stage = state ? watcherStage(state) : 0;
  const [mouse, setMouse] = useState({ x: 0, y: 0 });
  const [knocks, setKnocks] = useState<number[]>([]);
  const [lightning, setLightning] = useState(false);
  const [watcherAtWindow, setWatcherAtWindow] = useState(false);
  const [doorMsg, setDoorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!state?.audio) return;
    rainLoop();
    return () => stopAll();
  }, [state?.audio]);

  // Distant lightning: a soft brightening of the window (a hard flash only if flashing is allowed).
  useEffect(() => {
    if (reduced) return;
    let t: ReturnType<typeof setTimeout>;
    const loop = () => {
      t = setTimeout(() => {
        setLightning(true);
        if (stage >= 2 && Math.random() < 0.5) setWatcherAtWindow(true);
        setTimeout(() => setLightning(false), state?.flashing ? 140 : 900);
        setTimeout(() => setWatcherAtWindow(false), 2600);
        loop();
      }, 14000 + Math.random() * 16000);
    };
    loop();
    return () => clearTimeout(t);
  }, [reduced, stage, state?.flashing]);

  const onKnock = () => {
    const now = Date.now();
    const recent = [...knocks.filter((t) => now - t < 2500), now];
    knock(-0.4);
    setKnocks(recent);
    if (recent.length >= 3) {
      setKnocks([]);
      setWatcherAtWindow(true);
      setTimeout(() => setWatcherAtWindow(false), 3500);
      if (state && !state.solved.i) setTimeout(() => void solve('i', 'knock knock knock'), 1600);
    }
  };

  const door = () => {
    if (state?.solved.xiii) { onDoor?.(); return; }
    whisper(2);
    setDoorMsg(Object.keys(state?.solved ?? {}).length >= 12 ? 'It is waiting for its name.' : 'Locked from the other side.');
    setTimeout(() => setDoorMsg(null), 2600);
  };

  const shift = (k: number) => (reduced ? undefined : { transform: `translate3d(${mouse.x * k}px, ${mouse.y * k * 0.6}px, 0)` });
  const portraitChanged = ambient?.kind === 'reflection' || (stage >= 3 && ambient?.kind === 'shadow');
  const play = !reduced;

  return (
    <div className="relative h-full w-full overflow-hidden bg-black" aria-label="The study"
      onMouseMove={(e) => {
        const r = e.currentTarget.getBoundingClientRect();
        setMouse({ x: (e.clientX - r.left) / r.width - 0.5, y: (e.clientY - r.top) / r.height - 0.5 });
      }}>
      {/* the window: rain on glass at night, slightly oversized so parallax never shows an edge */}
      <div className="absolute inset-[-4%] transition-transform duration-700 ease-out" style={shift(-14)}>
        <Footage src={MEDIA.rainWindow} playing={play} rate={0.85} className="h-full w-full object-cover"
          style={{ objectPosition: '50% 62%', filter: 'grayscale(0.5) brightness(0.72) contrast(1.15) hue-rotate(-12deg)' }} />
        <AnimatePresence>
          {watcherAtWindow && (
            <motion.div className="absolute left-[34%] top-[16%]" initial={{ opacity: 0 }} animate={{ opacity: 0.75 }} exit={{ opacity: 0 }} transition={{ duration: 1.6 }}>
              <WatcherSilhouette height={360} />
            </motion.div>
          )}
        </AnimatePresence>
        {lightning && <div className="absolute inset-0 bg-[#c9d2e6]" style={{ opacity: state?.flashing ? 0.4 : 0.12 }} />}
      </div>
      <button type="button" onClick={onKnock} aria-label="Knock on the window" title="The window"
        className="absolute left-[8%] top-[6%] z-10 h-[52%] w-[62%] cursor-pointer rounded-lg focus-visible:outline-1" />

      {/* a spirit photograph hanging on the wall; at later stages it is not the same photograph */}
      <figure className="absolute right-[9%] top-[9%] w-[17%] min-w-[96px] p-[5px] shadow-[0_20px_60px_#000]" style={{ background: '#17120d', ...shift(-6) }} aria-label="A photograph on the wall">
        <div className="relative aspect-[383/575] overflow-hidden">
          <img src={MEDIA.britten} alt="" className="absolute inset-0 h-full w-full object-cover" style={{ filter: 'sepia(0.5) brightness(0.55) contrast(1.15)' }} />
          <motion.img src={MEDIA.barrett} alt="" className="absolute inset-0 h-full w-full object-cover" style={{ filter: 'sepia(0.4) brightness(0.55) contrast(1.2)' }}
            initial={false} animate={{ opacity: portraitChanged || stage >= 4 ? 1 : 0 }} transition={{ duration: 2.4 }} />
        </div>
      </figure>

      {/* the door to Room XIII: the far door of a real corridor, held in the dark at the right edge */}
      <button type="button" onClick={door} aria-label="The door" title="The door"
        className="absolute bottom-[22%] right-0 h-[58%] w-[9%] min-w-[54px] overflow-hidden" style={shift(-4)}>
        <PhotoCrop crop={{ src: MEDIA.corridor, cx: 85, cy: 58, h: 0.75 }} className="absolute inset-0"
          imgStyle={{ filter: 'grayscale(0.6) brightness(0.38) contrast(1.2)' }} />
        <span className="absolute inset-x-0 bottom-0 h-[2px] bg-[#d8c7a4]" style={{ opacity: ambient?.kind === 'shadow' ? 0.05 : 0.4 }} />
        {ambient?.kind === 'shadow' && <motion.span className="absolute bottom-0 h-[2px] w-1/3 bg-black" animate={{ left: ['0%', '70%'] }} transition={{ duration: 2.4 }} />}
        {state?.solved.xiii && <span className="absolute left-1/2 top-2 -translate-x-1/2 font-mono text-[11px] text-[#8a7a62]">XIII</span>}
      </button>

      {/* the desk: darkness rising from the bottom, with the candle and carved pumpkins on it */}
      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-[55%] bg-[linear-gradient(to_top,#000_38%,rgba(0,0,0,0.85)_62%,transparent)]" />
      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-[36%]" style={shift(10)}>
        <img src={MEDIA.pumpkinsPair} alt="" className="absolute bottom-[-6%] left-[-8%] w-[72%] mix-blend-screen"
          style={{ filter: 'brightness(1.35) saturate(1.1)', ...feather(60, 95) }} />
        <img src={MEDIA.pumpkinGrin} alt="" className="absolute bottom-[8%] left-[50%] w-[26%] mix-blend-screen"
          style={{ filter: 'brightness(1.1)', ...feather(40, 75) }} />
        <Footage src={MEDIA.candle} playing={play} className="absolute bottom-[40%] left-[72%] w-[11%] mix-blend-screen" style={feather(25, 72)} />
        <img src={MEDIA.pumpkinWindow} alt="" className="absolute bottom-[-2%] right-[-3%] w-[34%] mix-blend-screen transition-[filter] duration-1000"
          style={{ filter: stage >= 4 ? 'brightness(0.35) saturate(0.6)' : 'brightness(1)', ...feather(35, 72) }} />
      </div>

      {stage >= 3 && ambient?.kind === 'eyes' && (
        <motion.div className="pointer-events-none absolute bottom-[30%] right-[22%]" initial={{ opacity: 0 }} animate={{ opacity: [0, 0.9, 0] }} transition={{ duration: 4 }}>
          <WatcherEyes size={110} />
        </motion.div>
      )}
      {stage >= 2 && ambient?.kind === 'shadow' && (
        <motion.div className="pointer-events-none absolute bottom-[24%] right-[3%]" initial={{ opacity: 0 }} animate={{ opacity: [0, 0.5, 0] }} transition={{ duration: 3.4 }}>
          <WatcherSilhouette height={260} opacity={0.8} />
        </motion.div>
      )}

      {/* fog drifting across the floor, and real analogue grain over everything */}
      {play && settings?.effects.fog !== false && (
        <Footage src={MEDIA.fog} rate={0.6} className="pointer-events-none absolute inset-x-0 bottom-0 h-[60%] w-full object-cover opacity-30 mix-blend-screen"
          style={{ maskImage: 'linear-gradient(to top, #000 30%, transparent)', WebkitMaskImage: 'linear-gradient(to top, #000 30%, transparent)', filter: 'grayscale(1) brightness(0.8)' }} />
      )}
      {play && <Footage src={MEDIA.tvNoise} className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-[0.07] mix-blend-overlay" />}
      <div className="haunt-vignette pointer-events-none absolute inset-0" />

      <AnimatePresence>{doorMsg && <motion.p className="absolute bottom-6 right-8 text-[12px] text-[#a8997e]" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>{doorMsg}</motion.p>}</AnimatePresence>
    </div>
  );
}

function feather(inner = 35, outer = 72) {
  const m = `radial-gradient(ellipse at 50% 50%, #000 ${inner}%, transparent ${outer}%)`;
  return { maskImage: m, WebkitMaskImage: m };
}
