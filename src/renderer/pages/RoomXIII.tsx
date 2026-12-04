import { AnimatePresence, motion } from 'motion/react';
import { useState } from 'react';
import { ROOM_XIII_PAGES } from '@shared/horror/mysteries';
import { WatcherSilhouette } from '../horror/art';
import { heartbeat, whisper } from '../horror/audio';
import { useHorror } from '../horror/store';
import { useApp } from '../stores/app';

/** Room XIII: the secret room behind the study door. Reachable only after the Watcher has been named. */
export default function RoomXIII() {
  const state = useHorror((s) => s.state);
  const setEnding = useHorror((s) => s.setEnding);
  const go = useApp((s) => s.go);
  const [page, setPage] = useState(-1);
  const [turned, setTurned] = useState(false);
  if (!state?.solved.xiii) {
    return <div className="flex h-full items-center justify-center bg-black text-[12px] text-faint">There is no door here.</div>;
  }
  const readAll = page >= ROOM_XIII_PAGES.length - 1;
  const next = () => {
    const n = page + 1;
    setPage(n);
    if (n === ROOM_XIII_PAGES.length - 1) { setTimeout(() => { setTurned(true); heartbeat(5, 58); }, 1800); }
    else whisper(1.5);
  };

  return (
    <div className="relative h-full overflow-hidden bg-[#030303]">
      <svg viewBox="0 0 1200 700" preserveAspectRatio="xMidYMid slice" className="absolute inset-0 h-full w-full">
        <defs>
          <radialGradient id="lamp" cx="38%" cy="62%" r="40%"><stop offset="0" stopColor="#c9a56b" stopOpacity="0.22" /><stop offset="1" stopColor="#000" stopOpacity="0" /></radialGradient>
        </defs>
        <rect width="1200" height="700" fill="#060505" />
        {/* shelves of identical catalogues, receding */}
        {Array.from({ length: 6 }, (_, r) => (
          <g key={r} opacity={0.5 - r * 0.06}>
            <rect x="0" y={80 + r * 70} width="1200" height="4" fill="#15110d" />
            {Array.from({ length: 60 }, (_, i) => <rect key={i} x={i * 20} y={46 + r * 70} width="16" height="34" fill={i % 7 === 3 ? '#1d1711' : '#100d0a'} />)}
          </g>
        ))}
        <rect y="520" width="1200" height="180" fill="#040303" />
        <rect width="1200" height="700" fill="url(#lamp)" />
        <rect x="330" y="470" width="300" height="16" fill="#1a140e" />
        <rect x="345" y="486" width="12" height="120" fill="#120e0a" /><rect x="603" y="486" width="12" height="120" fill="#120e0a" />
        <rect x="430" y="452" width="110" height="20" fill="#2b2218" />
        <rect x="438" y="447" width="94" height="6" fill="#d8ccb2" opacity="0.7" />
        {/* empty chair */}
        <path d="M680 600 L680 470 L760 470 L760 600 M680 520 L760 520" stroke="#1a140e" strokeWidth="8" fill="none" />
      </svg>

      {/* her, at the far end, facing away until the last page */}
      <motion.div className="absolute bottom-[23%] right-[22%]" animate={{ opacity: turned ? 0.95 : 0.55, scale: turned ? 1.25 : 1 }} transition={{ duration: 3 }}>
        <WatcherSilhouette height={300} tilt={turned ? 4 : -9} />
      </motion.div>

      <div className="absolute left-[8%] top-[10%] max-w-[420px]">
        <p className="text-[11px] tracking-wide text-[#6b6050]">ROOM XIII</p>
        <h1 className="display mt-1 text-[26px] text-[#d8ccb2]">The catalogue</h1>
        <AnimatePresence mode="wait">
          <motion.p key={page} className="mt-4 min-h-[96px] text-[14px] leading-relaxed text-[#bdb29b]" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.8 }}>
            {page < 0 ? 'A desk. A lamp that should not be lit. A catalogue open to its last page.' : ROOM_XIII_PAGES[page]}
          </motion.p>
        </AnimatePresence>
        {!readAll && <button onClick={next} className="mt-4 text-[12px] text-[#a8997e] underline underline-offset-4 hover:text-[#e0d3b8]">{page < 0 ? 'Read the catalogue' : 'Turn the page'}</button>}
        {readAll && turned && !state.ending && (
          <motion.div className="mt-6 space-y-3" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 1 }}>
            <p className="text-[13px] italic text-[#d8ccb2]">She is facing you now. She is waiting for you to decide where she belongs.</p>
            <div className="flex gap-3">
              <button onClick={() => void setEnding('rest')} className="h-9 rounded-md bg-[#d8ccb2] px-4 text-[12.5px] font-medium text-[#120e0a] hover:bg-[#e8dcc2]">Close the catalogue</button>
              <button onClick={() => void setEnding('stay')} className="h-9 rounded-md px-4 text-[12.5px] text-[#a8997e] shadow-[inset_0_0_0_1px_#3a3024] hover:text-[#e0d3b8]">Leave it open</button>
            </div>
            <p className="text-[11px] text-[#5a554b]">Closing it lets her rest: the house grows quiet. Leaving it open keeps her with you.</p>
          </motion.div>
        )}
        {state.ending && (
          <motion.div className="mt-6 space-y-3" initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
            <p className="text-[13px] italic text-[#d8ccb2]">{state.ending === 'rest' ? 'The lamp goes out. For the first time in a long time, the study is only a study.' : 'She sits in the chair beside yours. She will keep reading over your shoulder.'}</p>
            <button onClick={() => go('threshold')} className="text-[12px] text-[#a8997e] underline underline-offset-4 hover:text-[#e0d3b8]">Return to the study</button>
          </motion.div>
        )}
      </div>
    </div>
  );
}
