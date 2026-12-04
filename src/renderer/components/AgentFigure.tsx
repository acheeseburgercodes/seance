import { motion } from 'motion/react';
import type { ReactNode } from 'react';
import type { StepState } from '../stores/executions';

/**
 * Individually drawn agent figures (64×64). Dormant figures are still; only real execution states animate them:
 * queued → faint eyes, active → eyes lit and a slow sway, completed → at rest, failed → eyes red.
 */
type Part = { body: ReactNode; eyes: ReactNode };

const ROBE = '#141417';
const EDGE = '#2c2c33';

const FIGURES: Record<string, Part> = {
  // The Medium: a veil over the whole head, one eye stitched into it.
  eye: {
    body: <><path d="M32 6 C20 6 16 18 17 30 C18 42 12 52 8 62 L56 62 C52 52 46 42 47 30 C48 18 44 6 32 6 Z" /><path d="M20 40 C26 46 38 46 44 40" fill="none" /></>,
    eyes: <path d="M25 24 Q32 18 39 24 Q32 30 25 24 Z M32 22.4 a1.6 1.6 0 1 0 0.01 0" />,
  },
  // The Wraith: a deep hood with nothing inside, a torn hem.
  wraith: {
    body: <><path d="M32 4 C18 6 14 20 15 34 C16 46 12 56 10 62 L16 58 L20 62 L25 57 L30 62 L35 57 L40 62 L44 58 L48 62 L54 62 C52 56 48 46 49 34 C50 20 46 6 32 4 Z" /><path d="M22 30 C22 18 42 18 42 30 C42 38 22 38 22 30 Z" fill="#050506" /></>,
    eyes: <><circle cx="28" cy="30" r="1.4" /><circle cx="36" cy="30" r="1.4" /></>,
  },
  // The Architect: a tall, narrow head behind a plain mask with a vertical slit; a set square at the shoulder.
  compass: {
    body: <><path d="M32 4 C25 4 23 12 23 20 C23 30 26 34 26 38 L14 44 L12 62 L52 62 L50 44 L38 38 C38 34 41 30 41 20 C41 12 39 4 32 4 Z" /><path d="M44 40 L58 62 L44 62 Z" fill="none" /></>,
    eyes: <path d="M31 12 h2 v16 h-2 Z" />,
  },
  // The Oracle: blindfolded, a third eye open above the cloth.
  oracle: {
    body: <><path d="M32 6 C22 6 18 14 18 24 C18 34 22 40 24 42 L12 50 L10 62 L54 62 L52 50 L40 42 C42 40 46 34 46 24 C46 14 42 6 32 6 Z" /><path d="M18 26 L46 26 L46 31 L18 31 Z" fill="#0a0a0c" /></>,
    eyes: <path d="M28 17 Q32 13 36 17 Q32 21 28 17 Z" />,
  },
  // The Archivist: hunched over an open book, a small lamp.
  tome: {
    body: <><path d="M26 8 C18 8 14 16 16 24 C17 30 14 36 10 42 L6 62 L58 62 L54 44 C50 38 44 34 38 32 C40 24 36 8 26 8 Z" /><path d="M24 48 L34 44 L44 48 L44 56 L34 52 L24 56 Z" fill="none" /></>,
    eyes: <><circle cx="22" cy="21" r="1.3" /><circle cx="28" cy="22" r="1.3" /><circle cx="48" cy="40" r="2.2" /></>,
  },
  // The Sentinel: wide-brimmed, holding a lantern out in front.
  shield: {
    body: <><path d="M10 18 L54 18 L46 14 L40 4 L24 4 L18 14 Z" /><path d="M24 18 C24 28 26 32 28 34 L16 40 L14 62 L50 62 L48 40 L36 34 C38 32 40 28 40 18 Z" /><path d="M48 38 L48 46 M44 46 L52 46 L51 56 L45 56 Z" fill="none" /></>,
    eyes: <><circle cx="29" cy="24" r="1.3" /><circle cx="35" cy="24" r="1.3" /><circle cx="48" cy="51" r="2.2" /></>,
  },
  // The Alchemist: a long-beaked mask in profile, a vial held close.
  flask: {
    body: <><path d="M30 6 C22 6 18 12 18 20 C18 26 22 30 24 32 L14 40 L12 62 L52 62 L50 42 L40 34 C42 32 44 30 44 28 L60 36 L44 22 C44 12 38 6 30 6 Z" /><path d="M24 46 L24 52 L20 60 L32 60 L28 52 L28 46 Z" fill="none" /></>,
    eyes: <circle cx="34" cy="18" r="2.4" />,
  },
  // The Spectre: a smooth, mouthless mask, faintly cracked.
  mask: {
    body: <><path d="M32 4 C20 4 16 14 16 26 C16 38 22 46 32 48 C42 46 48 38 48 26 C48 14 44 4 32 4 Z" fill="#1d1d21" /><path d="M14 48 C20 52 44 52 50 48 L54 62 L10 62 Z" /><path d="M38 8 L35 16 L38 21" fill="none" /></>,
    eyes: <><path d="M22 24 Q26 21 30 24 Q26 27 22 24 Z" /><path d="M34 24 Q38 21 42 24 Q38 27 34 24 Z" /></>,
  },
  // Hermes: a winged helm, no face beneath it.
  hermes: {
    body: <><path d="M32 6 C22 6 18 14 18 24 L18 34 C20 38 24 40 26 40 L14 46 L12 62 L52 62 L50 46 L38 40 C40 40 44 38 46 34 L46 24 C46 14 42 6 32 6 Z" /><path d="M18 22 L4 12 L8 22 L2 24 L10 28 L18 28 M46 22 L60 12 L56 22 L62 24 L54 28 L46 28" fill="none" /><path d="M22 26 C22 34 42 34 42 26 L42 36 C36 40 28 40 22 36 Z" fill="#050506" /></>,
    eyes: <><circle cx="28" cy="31" r="1.2" /><circle cx="36" cy="31" r="1.2" /></>,
  },
  // Custom entities: a plain hooded figure.
  default: {
    body: <><path d="M32 6 C22 6 18 14 18 24 C18 32 22 38 24 40 L12 46 L10 62 L54 62 L52 46 L40 40 C42 38 46 32 46 24 C46 14 42 6 32 6 Z" /></>,
    eyes: <><circle cx="27" cy="24" r="1.5" /><circle cx="37" cy="24" r="1.5" /></>,
  },
};

export function AgentFigure({ avatar, accent, state = 'dormant', size = 44, label, framed = true }: { avatar: string; accent: string; state?: StepState; size?: number; label?: string; framed?: boolean }) {
  const f = FIGURES[avatar] ?? FIGURES.default!;
  const active = state === 'active';
  const lit = state !== 'dormant';
  const eye = state === 'failed' ? '#ef6b6b' : active ? '#f3a361' : state === 'queued' ? accent : state === 'completed' ? '#a8a2c9' : '#3a3a42';
  return (
    <div className="relative inline-flex shrink-0 items-center justify-center" style={{ width: size, height: size }} title={label ? `${label} · ${state}` : undefined} aria-label={label ? `${label}: ${state}` : undefined}>
      {framed && <span className="absolute inset-0 rounded-[30%] transition-colors duration-500" style={{ background: '#0e0e10', boxShadow: `inset 0 0 0 1px ${active ? `${accent}80` : lit ? '#2f2f36' : '#202024'}` }} />}
      {active && <span className="absolute inset-0 animate-pulseRing rounded-[30%]" style={{ boxShadow: `0 0 0 1px ${accent}` }} />}
      <motion.svg viewBox="0 0 64 64" width={size * (framed ? 0.82 : 1)} height={size * (framed ? 0.82 : 1)} className="relative" aria-hidden
        animate={active ? { rotate: [-1.5, 1.5, -1.5], y: [0, -0.8, 0] } : { rotate: 0, y: 0 }} transition={active ? { duration: 3.2, repeat: Infinity, ease: 'easeInOut' } : { duration: 0.4 }}>
        <g fill={ROBE} stroke={lit ? `${accent}aa` : EDGE} strokeWidth="1.3" strokeLinejoin="round" opacity={state === 'failed' ? 0.7 : 1}>{f.body}</g>
        <motion.g fill={eye} animate={active ? { opacity: [0.65, 1, 0.65] } : { opacity: lit ? 0.9 : 0.6 }} transition={active ? { duration: 1.6, repeat: Infinity } : { duration: 0.4 }}
          style={{ filter: active ? `drop-shadow(0 0 3px ${eye})` : undefined }}>{f.eyes}</motion.g>
      </motion.svg>
      {state === 'completed' && <span className="absolute -bottom-0.5 -right-0.5 h-2 w-2 rounded-full bg-ok shadow-[0_0_0_2px_#070708]" />}
      {state === 'failed' && <span className="absolute -bottom-0.5 -right-0.5 h-2 w-2 rounded-full bg-bad shadow-[0_0_0_2px_#070708]" />}
    </div>
  );
}
