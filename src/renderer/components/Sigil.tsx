import { motion } from 'motion/react';
import type { StepState } from '../stores/executions';
import { AgentFigure } from './AgentFigure';

/** Original line-art glyphs for each entity. Drawn from simple geometry; no third-party art. */
const GLYPHS: Record<string, string[]> = {
  eye: ['M4 16 Q16 4 28 16 Q16 28 4 16 Z', 'M16 11 a5 5 0 1 0 0.01 0', 'M16 2 V6 M16 26 V30'],
  wraith: ['M8 28 V14 a8 8 0 0 1 16 0 V28 l-3 -3 -2.5 3 -2.5 -3 -2.5 3 -2.5 -3 Z', 'M13 14 h0.01 M19 14 h0.01'],
  compass: ['M16 3 L19 13 L29 16 L19 19 L16 29 L13 19 L3 16 L13 13 Z', 'M16 12 a4 4 0 1 0 0.01 0'],
  oracle: ['M16 4 a12 12 0 1 0 0.01 0', 'M16 9 a7 7 0 1 0 0.01 0', 'M10 16 h12 M16 10 v12'],
  tome: ['M6 5 h9 a3 3 0 0 1 3 3 V27 a3 3 0 0 0 -3 -3 H6 Z', 'M26 5 h-5 a3 3 0 0 0 -3 3 V27 a3 3 0 0 1 3 -3 h5 Z', 'M9 10 h5 M9 14 h5'],
  shield: ['M16 3 L27 7 V15 C27 22 22 27 16 29 C10 27 5 22 5 15 V7 Z', 'M11 16 l4 4 6 -8'],
  flask: ['M13 4 h6 M14 4 V12 L6 26 a2 2 0 0 0 2 3 h16 a2 2 0 0 0 2 -3 L18 12 V4', 'M9 21 h14'],
  mask: ['M5 9 Q16 3 27 9 Q27 22 16 28 Q5 22 5 9 Z', 'M10 14 q2 -2 4 0 M18 14 q2 -2 4 0', 'M12 21 q4 3 8 0'],
  hermes: ['M16 4 V28', 'M10 8 q6 4 12 0', 'M8 14 q8 6 16 0', 'M16 6 a2 2 0 1 0 0.01 0', 'M11 22 q5 -4 10 0'],
  star: ['M16 3 L19.5 12.5 L29 13 L21.5 19 L24 28.5 L16 23 L8 28.5 L10.5 19 L3 13 L12.5 12.5 Z'],
  moon: ['M21 4 a12 12 0 1 0 7 20 a10 10 0 0 1 -7 -20 Z'],
  key: ['M12 16 a6 6 0 1 0 0.01 0', 'M18 16 H29 M25 16 V20 M28 16 V19'],
  sigil: ['M16 3 L28 24 H4 Z', 'M16 29 L4 8 H28 Z', 'M16 11 a5 5 0 1 0 0.01 0'],
};
export const AVATARS = Object.keys(GLYPHS);

export function Glyph({ name, size = 28, color = 'currentColor', strokeWidth = 1.4, draw = false }: { name: string; size?: number; color?: string; strokeWidth?: number; draw?: boolean }) {
  const paths = GLYPHS[name] ?? GLYPHS.sigil!;
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" fill="none" stroke={color} strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      {paths.map((d, i) =>
        draw ? (
          <motion.path key={i} d={d} initial={{ pathLength: 0, opacity: 0 }} animate={{ pathLength: 1, opacity: 1 }} transition={{ duration: 1.1, delay: i * 0.15, ease: 'easeInOut' }} />
        ) : (
          <path key={i} d={d} />
        ),
      )}
    </svg>
  );
}

/** An agent's figure. Only animated when the agent is genuinely queued or executing. */
export function AgentSigil(p: { avatar: string; accent: string; state?: StepState; size?: number; label?: string }) {
  return <AgentFigure {...p} />;
}

/** The v1 glyph badge, kept for compact contexts. */
export function AgentGlyphBadge({ avatar, accent, state = 'dormant', size = 44, label }: { avatar: string; accent: string; state?: StepState; size?: number; label?: string }) {
  const active = state === 'active';
  const lit = state !== 'dormant';
  const color = state === 'failed' ? '#E5727F' : lit ? accent : '#3f3f47';
  return (
    <div className="relative inline-flex items-center justify-center" style={{ width: size, height: size }} aria-label={label ? `${label}: ${state}` : undefined} title={label ? `${label} — ${state}` : undefined}>
      {active && <span className="absolute inset-0 animate-pulseRing rounded-full" style={{ boxShadow: `0 0 0 1px ${accent}` }} />}
      <span className="absolute inset-0 rounded-full transition-all duration-500"
        style={{ background: lit ? `radial-gradient(circle, ${accent}22 0%, transparent 70%)` : 'transparent', boxShadow: active ? `0 0 calc(22px * var(--fx)) -4px ${accent}` : 'none', border: `1px solid ${lit ? `${accent}77` : '#26262b'}` }} />
      <Glyph name={avatar} size={size * 0.58} color={color} strokeWidth={state === 'completed' ? 1.6 : 1.3} />
      {state === 'completed' && <span className="absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full bg-ok shadow-[0_0_0_2px_#070708]" />}
      {state === 'failed' && <span className="absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full bg-bad shadow-[0_0_0_2px_#070708]" />}
    </div>
  );
}

/** The large interactive portal sigil on the Threshold. */
export function PortalSigil({ size = 300, awake = false, onClick }: { size?: number; awake?: boolean; onClick?: () => void }) {
  const r = (n: number) => (size / 2) * n;
  return (
    <motion.button type="button" onClick={onClick} aria-label="SÉANCE sigil" className="relative rounded-full focus:outline-none" style={{ width: size, height: size }} whileHover={{ scale: 1.015 }}>
      <div className="absolute inset-[12%] rounded-full animate-breathe" style={{ background: 'radial-gradient(circle, rgba(137,80,230,0.22) 0%, rgba(85,34,168,0.08) 45%, transparent 70%)' }} />
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} fill="none" className="absolute inset-0">
        <g stroke="#b4a5ff" strokeWidth={1} strokeLinecap="round">
          <motion.circle cx={r(1)} cy={r(1)} r={r(0.94)} strokeOpacity={0.35} initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 2.2, ease: 'easeInOut' }} />
          <motion.circle cx={r(1)} cy={r(1)} r={r(0.78)} strokeOpacity={0.5} strokeDasharray="2 7" initial={{ rotate: 0 }} animate={{ rotate: awake ? 360 : 0 }} transition={{ duration: 120, repeat: Infinity, ease: 'linear' }} style={{ originX: '50%', originY: '50%' }} />
          {[0, 1].map((k) => {
            const pts = Array.from({ length: 3 }, (_, i) => {
              const a = (Math.PI * 2 * i) / 3 + (k ? Math.PI : 0) - Math.PI / 2;
              return `${r(1) + Math.cos(a) * r(0.66)},${r(1) + Math.sin(a) * r(0.66)}`;
            });
            return <motion.polygon key={k} points={pts.join(' ')} strokeOpacity={0.75} initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 1.8, delay: 0.6 + k * 0.3, ease: 'easeInOut' }} />;
          })}
          <motion.circle cx={r(1)} cy={r(1)} r={r(0.22)} strokeOpacity={0.9} initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 1.2, delay: 1.4 }} />
          {Array.from({ length: 12 }, (_, i) => {
            const a = (Math.PI * 2 * i) / 12;
            return <motion.line key={i} x1={r(1) + Math.cos(a) * r(0.86)} y1={r(1) + Math.sin(a) * r(0.86)} x2={r(1) + Math.cos(a) * r(0.9)} y2={r(1) + Math.sin(a) * r(0.9)} strokeOpacity={0.6} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 1.6 + i * 0.04 }} />;
          })}
        </g>
        <motion.circle cx={r(1)} cy={r(1)} r={r(0.05)} fill="#d9d2ff" initial={{ opacity: 0 }} animate={{ opacity: [0.4, 1, 0.4] }} transition={{ duration: 4, repeat: Infinity, delay: 2 }} />
      </svg>
    </motion.button>
  );
}
