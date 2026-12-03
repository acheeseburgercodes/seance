import { motion } from 'motion/react';
import { useEffect } from 'react';

/** Brief opening: darkness, particles, a forming sigil, the logotype. Skippable; shown once unless re-enabled. */
export function Startup({ onDone }: { onDone: () => void }) {
  useEffect(() => {
    const t = setTimeout(onDone, 3600);
    const k = () => onDone();
    window.addEventListener('keydown', k);
    return () => { clearTimeout(t); window.removeEventListener('keydown', k); };
  }, [onDone]);
  return (
    <motion.div className="fixed inset-0 z-[100] flex cursor-pointer flex-col items-center justify-center bg-abyss" onClick={onDone} exit={{ opacity: 0 }} transition={{ duration: 0.6 }} role="presentation">
      {Array.from({ length: 28 }, (_, i) => (
        <motion.span key={i} className="absolute h-[2px] w-[2px] rounded-full bg-violet-pale"
          style={{ left: `${50 + Math.cos(i * 2.4) * (20 + (i % 7) * 4)}%`, top: `${50 + Math.sin(i * 2.4) * (16 + (i % 5) * 5)}%` }}
          initial={{ opacity: 0, scale: 0.5 }} animate={{ opacity: [0, 0.8, 0.2], scale: 1, y: -20 }} transition={{ duration: 3, delay: 0.2 + (i % 10) * 0.08 }} />
      ))}
      <svg width="180" height="180" viewBox="0 0 32 32" fill="none" stroke="#A779FF" strokeWidth="0.5" strokeLinecap="round">
        {['M16 3 L28 24 H4 Z', 'M16 29 L4 8 H28 Z', 'M16 11 a5 5 0 1 0 0.01 0', 'M16 1.5 a14.5 14.5 0 1 0 0.01 0'].map((d, i) => (
          <motion.path key={d} d={d} initial={{ pathLength: 0, opacity: 0 }} animate={{ pathLength: 1, opacity: 1 }} transition={{ duration: 1.3, delay: 0.4 + i * 0.25, ease: 'easeInOut' }} />
        ))}
      </svg>
      <motion.h1 className="rite mt-8 text-4xl text-moon glow-text" initial={{ opacity: 0, letterSpacing: '0.6em' }} animate={{ opacity: 1, letterSpacing: '0.3em' }} transition={{ duration: 1.4, delay: 1.5 }}>SÉANCE</motion.h1>
      <motion.p className="script mt-3 text-lg italic text-muted" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 2.3, duration: 0.8 }}>Every question summons a deeper understanding.</motion.p>
      <p className="absolute bottom-6 text-[11px] text-muted/60">Click or press any key to skip</p>
    </motion.div>
  );
}
