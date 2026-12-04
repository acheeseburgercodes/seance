import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { mysteryForPage, PAGE_MYSTERIES } from '@shared/horror/mysteries';
import { mysteriesEnabled } from '@shared/horror/types';
import { useApp } from '../stores/app';
import { WatcherSilhouette } from './art';
import { knock, staticBurst, whisper } from './audio';
import { useHorror } from './store';

/**
 * The reliquary: a small window at the foot of the sidebar where each page's mystery lives.
 * It sits outside the working area so it never covers real content.
 */
export function Reliquary() {
  const page = useApp((s) => s.page);
  const state = useHorror((s) => s.state);
  const openJournal = useHorror((s) => s.openJournal);
  if (!state || !mysteriesEnabled(state)) return null;
  const m = mysteryForPage(page);
  const count = PAGE_MYSTERIES.filter((x) => state.solved[x.id]).length;
  return (
    <div className="mx-2 mb-2 overflow-hidden rounded-lg bg-[#0a0a0b] shadow-[inset_0_0_0_1px_#1e1e22]" data-horror>
      <div className="flex items-center justify-between px-2.5 pt-2 text-[10px] text-faint">
        <span>{m ? `${m.numeral} · ${m.title}` : 'Nothing here'}</span>
        <span title={`${count} of 12 fragments`} className="font-mono">{PAGE_MYSTERIES.map((x) => (state.solved[x.id] ? x.letter : '·')).join('')}</span>
      </div>
      <div className="relative h-[118px]">
        {m && state.solved[m.id] ? (
          <button onClick={() => openJournal(m.id)} className="flex h-full w-full flex-col items-center justify-center gap-1 text-[11px] text-[#8f8574] hover:text-[#c9bca2]">
            <span className="font-mono text-[22px] text-[#a8997e]">{m.letter}</span>
            Read the page
          </button>
        ) : m ? <Trace page={m.page} /> : (
          <div className="flex h-full items-center justify-center text-[11px] text-faint">{state.solved.xiii ? 'The door is open.' : '…'}</div>
        )}
      </div>
      {m && !state.solved[m.id] && <p className="px-2.5 pb-2 text-[10.5px] leading-snug text-[#6d6a63]">{m.hint}</p>}
    </div>
  );
}

function Trace({ page }: { page: string }) {
  switch (page) {
    case 'threshold': return <Center><span className="text-[11px] text-[#7d776c]">The window is in the study.</span></Center>;
    case 'crypt': return <Candle />;
    case 'ritual': return <Planchette />;
    case 'coven': return <Portrait />;
    case 'forge': return <Mirror />;
    case 'soulmap': return <Stars />;
    case 'grimoire': return <Answer id="vii" placeholder="your answer" prompt="“The more you take, the more you leave behind.”" />;
    case 'athenaeum': return <Clock />;
    case 'trial': return <Answer id="ix" placeholder="a number" prompt="How many faces were carved?" />;
    case 'resurrection': return <Photograph />;
    case 'gateway': return <Wireless />;
    case 'settings': return <Answer id="xii" placeholder="····" prompt="The lock has four wheels." mono />;
    default: return null;
  }
}

const Center = ({ children }: { children: ReactNode }) => <div className="flex h-full items-center justify-center">{children}</div>;

function useSolve(id: string) {
  const solve = useHorror((s) => s.solve);
  const [wrong, setWrong] = useState(false);
  return {
    wrong,
    attempt: async (answer: string) => {
      const r = await solve(id, answer);
      if (!r.ok) { setWrong(true); whisper(1.2); setTimeout(() => setWrong(false), 1400); }
      return r.ok;
    },
  };
}

function Answer({ id, prompt, placeholder, mono }: { id: string; prompt: string; placeholder: string; mono?: boolean }) {
  const { attempt, wrong } = useSolve(id);
  const [v, setV] = useState('');
  return (
    <form className="flex h-full flex-col justify-center gap-2 px-2.5" onSubmit={async (e) => { e.preventDefault(); if (v.trim() && !(await attempt(v))) setV(''); }}>
      <p className="text-[11.5px] italic leading-snug text-[#a39a88]">{prompt}</p>
      <input value={v} onChange={(e) => setV(e.target.value)} placeholder={placeholder} aria-label={prompt} maxLength={40}
        className={`h-7 rounded bg-[#121213] px-2 text-[12px] text-[#d8d0bf] placeholder:text-[#4a4741] focus:outline-none ${mono ? 'font-mono tracking-[0.4em]' : ''} ${wrong ? 'haunt-shake shadow-[inset_0_0_0_1px_#4a1d1d]' : 'shadow-[inset_0_0_0_1px_#232326]'}`} />
    </form>
  );
}

/** II. Hold the flame until it goes out. */
function Candle() {
  const { attempt } = useSolve('ii');
  const [held, setHeld] = useState(0);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);
  const stop = () => { if (timer.current) clearInterval(timer.current); timer.current = null; setHeld(0); };
  const start = () => {
    stop();
    timer.current = setInterval(() => setHeld((h) => {
      if (h >= 30) { stop(); void attempt('snuffed'); return 30; }
      return h + 1;
    }), 100);
  };
  const k = 1 - held / 30;
  return (
    <button className="relative flex h-full w-full items-end justify-center pb-3" onPointerDown={start} onPointerUp={stop} onPointerLeave={stop} aria-label="Hold the candle">
      <div className="absolute inset-0" style={{ background: `radial-gradient(circle at 50% 55%, rgba(240,150,70,${0.22 * k}), transparent 55%)` }} />
      <svg viewBox="0 0 40 80" height="86">
        <path d="M20 8 C15 18 15 26 20 28 C25 26 25 18 20 8 Z" fill="#ffbd73" opacity={k} className="animate-flicker" style={{ transform: `scale(${0.4 + 0.6 * k})`, transformOrigin: '20px 28px' }} />
        {held >= 30 && <path d="M20 28 C14 18 24 12 18 2" stroke="#55524c" strokeWidth="1.2" fill="none" opacity="0.7" />}
        <rect x="14" y="28" width="12" height="46" fill="#cfc4ab" rx="1" />
        <path d="M14 34 q3 6 0 12" stroke="#b5aa90" fill="none" />
      </svg>
    </button>
  );
}

/** III. Spell the word. */
function Planchette() {
  const { attempt, wrong } = useSolve('iii');
  const [seq, setSeq] = useState('');
  const letters = 'ADEHLMSU';
  const press = async (l: string) => {
    const next = seq + l;
    setSeq(next);
    if (next.length === 4) { const ok = await attempt(next); if (!ok) setTimeout(() => setSeq(''), 600); }
  };
  return (
    <div className={`flex h-full flex-col items-center justify-center gap-2 ${wrong ? 'haunt-shake' : ''}`}>
      <div className="grid grid-cols-4 gap-1">
        {letters.split('').map((l) => <button key={l} onClick={() => void press(l)} className="h-7 w-8 rounded bg-[#121213] font-mono text-[12px] text-[#a8997e] shadow-[inset_0_0_0_1px_#232326] hover:text-[#e0d3b8]">{l}</button>)}
      </div>
      <span className="h-4 font-mono text-[12px] tracking-[0.4em] text-[#c9bca2]">{seq}</span>
    </div>
  );
}

/** IV. Nine figures; one never had a face. */
function Portrait() {
  const { attempt } = useSolve('iv');
  const [shiver, setShiver] = useState<number | null>(null);
  return (
    <div className="flex h-full items-center justify-center">
      <div className="grid grid-cols-9 items-end gap-[3px] rounded bg-[#15130f] px-2 py-3 shadow-[inset_0_0_0_1px_#2a251d] [filter:sepia(0.6)]">
        {Array.from({ length: 9 }, (_, i) => (
          <button key={i} aria-label={`Figure ${i + 1}`} onClick={() => { if (i === 6) void attempt('faceless'); else { setShiver(i); whisper(0.8); setTimeout(() => setShiver(null), 500); } }}
            className={`flex flex-col items-center ${shiver === i ? 'haunt-shake' : ''}`}>
            <svg viewBox="0 0 14 30" width="15" height={i % 2 ? 34 : 38}>
              <ellipse cx="7" cy="6" rx="5" ry="5.6" fill="#4a4132" />
              {i !== 6 && <><circle cx="5.2" cy="5.6" r="0.9" fill="#1a160f" /><circle cx="8.8" cy="5.6" r="0.9" fill="#1a160f" /><path d="M5.5 8.4 h3" stroke="#1a160f" strokeWidth="0.6" /></>}
              <path d="M2 30 C2 18 4 12 7 12 C10 12 12 18 12 30 Z" fill="#2d271d" />
            </svg>
          </button>
        ))}
      </div>
    </div>
  );
}

/** V. Stand still for thirteen seconds; the reflection catches up. */
function Mirror() {
  const { attempt } = useSolve('v');
  const [still, setStill] = useState(0);
  useEffect(() => {
    let last = Date.now();
    const move = () => { last = Date.now(); setStill(0); };
    window.addEventListener('mousemove', move);
    window.addEventListener('keydown', move);
    const t = setInterval(() => setStill(Math.floor((Date.now() - last) / 1000)), 500);
    return () => { clearInterval(t); window.removeEventListener('mousemove', move); window.removeEventListener('keydown', move); };
  }, []);
  const visible = still >= 13;
  return (
    <Center>
      <div className="relative h-[100px] w-[70px] overflow-hidden rounded-[50%] bg-[radial-gradient(ellipse_at_40%_30%,#23262c,#0c0d10_70%)] shadow-[0_0_0_4px_#1d1914,0_0_0_5px_#2e281f]">
        <AnimatePresence>
          {visible && (
            <motion.button className="absolute inset-0 flex items-end justify-center" initial={{ opacity: 0 }} animate={{ opacity: 0.9 }} exit={{ opacity: 0 }} transition={{ duration: 2.5 }} onClick={() => void attempt('reflection')} aria-label="The reflection">
              <WatcherSilhouette height={96} tilt={-16} />
            </motion.button>
          )}
        </AnimatePresence>
      </div>
    </Center>
  );
}

/** VI. Seven stars, each faintly lettered. */
function Stars() {
  const { attempt, wrong } = useSolve('vi');
  const [seq, setSeq] = useState<string[]>([]);
  const stars = [{ l: 'D', x: 18, y: 30 }, { l: 'M', x: 150, y: 24 }, { l: 'E', x: 60, y: 80 }, { l: 'R', x: 104, y: 62 }, { l: 'A', x: 34, y: 54 }, { l: 'S', x: 174, y: 82 }, { l: 'H', x: 128, y: 96 }];
  const pick = async (l: string) => {
    const next = [...seq, l];
    setSeq(next);
    if (next.length === 2) { const ok = await attempt(next.join('-').toLowerCase()); if (!ok) setTimeout(() => setSeq([]), 500); }
  };
  const pts = seq.map((l) => stars.find((s) => s.l === l)!);
  return (
    <svg viewBox="0 0 196 118" className={`h-full w-full ${wrong ? 'haunt-shake' : ''}`}>
      {pts.length === 2 && <line x1={pts[0]!.x} y1={pts[0]!.y} x2={pts[1]!.x} y2={pts[1]!.y} stroke="#8f8574" strokeWidth="0.8" />}
      {stars.map((s) => (
        <g key={s.l} className="cursor-pointer" onClick={() => void pick(s.l)}>
          <circle cx={s.x} cy={s.y} r="9" fill="transparent" />
          <circle cx={s.x} cy={s.y} r={seq.includes(s.l) ? 2.4 : 1.6} fill="#d8d3c6" opacity={seq.includes(s.l) ? 1 : 0.7} />
          <text x={s.x + 4} y={s.y - 4} fontSize="7" fill="#4f4b44" fontFamily="Geist Mono Variable">{s.l.toLowerCase()}</text>
        </g>
      ))}
    </svg>
  );
}

/** VIII. A stopped clock. Set the time. */
function Clock() {
  const { attempt, wrong } = useSolve('viii');
  const [h, setH] = useState(3);
  const [m, setM] = useState(0);
  const ha = ((h % 12) + m / 60) * 30, ma = m * 6;
  return (
    <div className={`flex h-full items-center justify-center gap-3 ${wrong ? 'haunt-shake' : ''}`}>
      <svg viewBox="0 0 60 60" width="78" height="78">
        <circle cx="30" cy="30" r="27" fill="#141311" stroke="#2c2720" strokeWidth="2" />
        {Array.from({ length: 12 }, (_, i) => <line key={i} x1="30" y1="6" x2="30" y2="9" stroke="#4a4438" transform={`rotate(${i * 30} 30 30)`} />)}
        <line x1="30" y1="30" x2="30" y2="16" stroke="#b5a78c" strokeWidth="2" transform={`rotate(${ha} 30 30)`} />
        <line x1="30" y1="30" x2="30" y2="10" stroke="#8f8574" strokeWidth="1" transform={`rotate(${ma} 30 30)`} />
      </svg>
      <div className="flex flex-col gap-1 text-[11px] text-[#8f8574]">
        <div className="flex items-center gap-1">h <button className="px-1 hover:text-moon" onClick={() => setH((x) => (x % 12) + 1)} aria-label="Hour forward">+</button></div>
        <div className="flex items-center gap-1">m <button className="px-1 hover:text-moon" onClick={() => setM((x) => (x + 1) % 60)} aria-label="Minute forward">+</button><button className="px-1 hover:text-moon" onClick={() => setM((x) => (x + 10) % 60)} aria-label="Ten minutes forward">++</button></div>
        <span className="font-mono text-[#c9bca2]">{h}:{String(m).padStart(2, '0')}</span>
        <button className="text-left hover:text-moon" onClick={() => void attempt(`${h}:${String(m).padStart(2, '0')}`)}>wind it</button>
      </div>
    </div>
  );
}

/** X. Hold the photograph to the light until it develops. */
function Photograph() {
  const { attempt } = useSolve('x');
  const [dev, setDev] = useState(0);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);
  const stop = () => { if (timer.current) clearInterval(timer.current); timer.current = null; };
  const start = () => {
    stop();
    timer.current = setInterval(() => setDev((d) => {
      if (d >= 50) { stop(); void attempt('developed'); return 50; }
      return d + 1;
    }), 100);
  };
  const k = dev / 50;
  return (
    <button className="flex h-full w-full items-center justify-center" onPointerDown={start} onPointerUp={stop} onPointerLeave={stop} aria-label="Hold the photograph">
      <div className="relative h-[86px] w-[112px] bg-[#e8e1cf] p-1.5 shadow-lift" style={{ transform: 'rotate(-3deg)' }}>
        <div className="relative h-full w-full overflow-hidden bg-[#0f0d0a]" style={{ filter: `sepia(1) brightness(${0.15 + 0.8 * k})` }}>
          <div className="absolute bottom-0 left-[18%] h-[60%] w-[30%] bg-[#2a2219]" />
          <div className="absolute bottom-0 right-[20%] h-[70%] w-[8%] bg-[#3a2f22]" />
          <div className="absolute bottom-[8%] right-[44%]" style={{ opacity: k }}><WatcherSilhouette height={58} /></div>
        </div>
        {k > 0.85 && <span className="absolute bottom-[-14px] right-0 font-mono text-[9px] text-[#8f8574]">1913</span>}
      </div>
    </button>
  );
}

/** XI. Tune the wireless to the only station left. */
function Wireless() {
  const { attempt, wrong } = useSolve('xi');
  const [f, setF] = useState(10.5);
  const near = Math.abs(f - 13.13) < 0.02;
  const stopNoise = useRef<() => void>(() => undefined);
  useEffect(() => () => stopNoise.current(), []);
  return (
    <div className={`flex h-full flex-col justify-center gap-2 px-3 ${wrong ? 'haunt-shake' : ''}`}>
      <div className="flex items-center justify-between font-mono text-[12px]"><span className="text-[#c9bca2]">{f.toFixed(2)}</span><span className="text-[10px] text-[#6d6a63]">{near ? '…a voice…' : 'static'}</span></div>
      <input type="range" min={10} max={16} step={0.01} value={f} aria-label="Wireless frequency" className="accent-[#8f8574]"
        onChange={(e) => { setF(Number(e.target.value)); stopNoise.current(); stopNoise.current = staticBurst(0.25, 0.05); }} />
      <button className="self-start text-[11px] text-[#8f8574] hover:text-moon" onClick={() => { knock(0); void attempt(f.toFixed(2)); }}>hold this station</button>
    </div>
  );
}
