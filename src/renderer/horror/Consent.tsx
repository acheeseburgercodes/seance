import { motion } from 'motion/react';
import { useState } from 'react';
import type { HorrorLevel } from '@shared/horror/types';
import { Toggle } from '../components/ui';
import { useHorror } from './store';

export const LEVELS: Array<{ id: HorrorLevel; name: string; desc: string }> = [
  { id: 'off', name: 'Off', desc: 'A clean workspace. Nothing supernatural, ever.' },
  { id: 'atmosphere', name: 'Atmosphere', desc: 'The study, rain and candlelight. No mysteries, no scares.' },
  { id: 'haunted', name: 'Haunted', desc: 'The Watcher, thirteen mysteries, rare scares if you allow them.' },
  { id: 'nightmare', name: 'Nightmare', desc: 'She is closer and less patient. For those who want to be frightened.' },
];

/** First-run consent. Shown before anything horror-related; the workspace works the same in every choice. */
export function Consent() {
  const state = useHorror((s) => s.state);
  const setPrefs = useHorror((s) => s.setPrefs);
  const [level, setLevel] = useState<HorrorLevel>('off');
  const [scares, setScares] = useState(false);
  const [audio, setAudio] = useState(false);
  const [flashing, setFlashing] = useState(false);
  if (!state || state.consented) return null;
  const haunting = level === 'haunted' || level === 'nightmare';
  return (
    <motion.div className="fixed inset-0 z-[150] flex items-center justify-center bg-[#050506]" initial={{ opacity: 0 }} animate={{ opacity: 1 }} role="dialog" aria-label="Choose your experience" data-horror>
      <div className="w-[640px]">
        <p className="text-[12px] text-faint">Before you begin</p>
        <h1 className="display mt-1 text-[28px] text-moon">SÉANCE can be haunted.</h1>
        <p className="mt-2 max-w-[540px] text-[13px] leading-relaxed text-muted">
          Alongside the workspace there is an optional psychological horror experience: an entity that lives in the app, mysteries hidden on every page, and jump scares.
          It never touches your files, agents, providers or notes. You can change this at any time in Settings.
        </p>
        <div className="mt-6 grid grid-cols-2 gap-2" role="radiogroup" aria-label="Experience level">
          {LEVELS.map((l) => (
            <button key={l.id} role="radio" aria-checked={level === l.id} onClick={() => setLevel(l.id)}
              className={`rounded-lg p-3.5 text-left transition-colors ${level === l.id ? 'bg-surface shadow-[inset_0_0_0_1px_#9d8cf2]' : 'bg-obsidian shadow-rim hover:bg-surface'}`}>
              <div className="text-[13.5px] font-medium text-moon">{l.name}</div>
              <div className="mt-0.5 text-[12px] leading-snug text-muted">{l.desc}</div>
            </button>
          ))}
        </div>
        <div className="mt-4 space-y-2.5 rounded-lg bg-obsidian p-3.5 shadow-rim">
          <Toggle checked={scares && haunting} disabled={!haunting} onChange={setScares} label={<span className="text-[12.5px]">Allow jump scares <span className="text-muted">(sudden images and sound; never during running tasks)</span></span>} />
          <Toggle checked={audio && level !== 'off'} disabled={level === 'off'} onChange={setAudio} label={<span className="text-[12.5px]">Sound <span className="text-muted">(rain, whispers, knocks; headphones recommended)</span></span>} />
          <Toggle checked={flashing && haunting} disabled={!haunting} onChange={setFlashing} label={<span className="text-[12.5px]">Allow flashing light <span className="text-muted">(leave off if you are photosensitive)</span></span>} />
        </div>
        <div className="mt-5 flex items-center justify-between">
          <p className="text-[11.5px] text-faint">Scares can always be dismissed with any key.</p>
          <button className="h-9 rounded-md bg-[#8f80ea] px-5 text-[13px] font-medium text-[#0b0b0d] hover:bg-[#a194f2]"
            onClick={() => void setPrefs({ consented: true, level, jumpScares: scares && haunting, audio: audio && level !== 'off', spatialAudio: audio && level !== 'off', flashing: flashing && haunting })}>
            Continue
          </button>
        </div>
      </div>
    </motion.div>
  );
}
