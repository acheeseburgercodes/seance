import { useState } from 'react';
import { decidePreview } from '@shared/horror/director';
import { PAGE_MYSTERIES, recoveredName } from '@shared/horror/mysteries';
import type { ScareId } from '@shared/horror/types';
import { Button, Panel, Toggle } from '../components/ui';
import { useApp } from '../stores/app';
import { LEVELS } from './Consent';
import { directorContext } from './HorrorRoot';
import { useHorror } from './store';

const SCARES: Array<{ id: ScareId; name: string; desc: string }> = [
  { id: 'knock', name: 'The knock', desc: 'Three knocks and a door that should be closed.' },
  { id: 'reflection', name: 'The reflection', desc: 'A mirror that shows one more person than the room.' },
  { id: 'static', name: 'The static', desc: 'The screen stops being yours for a moment.' },
  { id: 'corridor', name: 'The corridor', desc: 'A hallway that gets shorter every time the light goes out.' },
];

export function HauntedSettings() {
  const state = useHorror((s) => s.state);
  const setPrefs = useHorror((s) => s.setPrefs);
  const startScare = useHorror((s) => s.startScare);
  const reset = useHorror((s) => s.reset);
  const toast = useApp((s) => s.toast);
  const [confirmReset, setConfirmReset] = useState(false);
  if (!state) return null;
  const haunting = state.level === 'haunted' || state.level === 'nightmare';
  const solved = PAGE_MYSTERIES.filter((m) => state.solved[m.id]).length;

  const preview = (id: ScareId) => {
    const d = decidePreview(directorContext(), id);
    if ('blocked' in d) { toast('A task is running. Previews wait until it finishes.'); return; }
    // Let the click that triggered this finish before the overlay starts listening for dismissal.
    setTimeout(() => startScare(id, true), 250);
  };

  return (
    <>
      <Panel title="Haunted experience" bodyClass="space-y-4 p-4">
        <p className="text-[12.5px] leading-relaxed text-muted">An optional psychological horror layer that lives beside the workspace. It works offline, never touches files, agents, providers or notes, and never interrupts a running task.</p>
        <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Experience level">
          {LEVELS.map((l) => (
            <button key={l.id} role="radio" aria-checked={state.level === l.id} onClick={() => void setPrefs({ level: l.id, consented: true })}
              className={`rounded-lg p-3 text-left ${state.level === l.id ? 'bg-surface shadow-[inset_0_0_0_1px_#9d8cf2]' : 'bg-void shadow-rim hover:bg-surface'}`}>
              <div className="text-[13px] font-medium">{l.name}</div>
              <div className="mt-0.5 text-[11.5px] leading-snug text-muted">{l.desc}</div>
            </button>
          ))}
        </div>
        <div className="space-y-2.5">
          <Toggle checked={state.jumpScares} disabled={!haunting} onChange={(v) => void setPrefs({ jumpScares: v })} label={<span className="text-[12.5px]">Allow jump scares <span className="text-muted">(off by default; never on Gateway, Settings, Forge or Trials)</span></span>} />
          <Toggle checked={state.audio} disabled={state.level === 'off'} onChange={(v) => void setPrefs({ audio: v, spatialAudio: v && state.spatialAudio })} label={<span className="text-[12.5px]">Sound</span>} />
          <Toggle checked={state.spatialAudio} disabled={!state.audio} onChange={(v) => void setPrefs({ spatialAudio: v })} label={<span className="text-[12.5px]">Spatial audio <span className="text-muted">(headphones)</span></span>} />
          <Toggle checked={state.flashing} disabled={!haunting} onChange={(v) => void setPrefs({ flashing: v })} label={<span className="text-[12.5px]">Allow flashing light <span className="text-muted">(photosensitivity warning)</span></span>} />
          <label className="flex items-center gap-3 text-[12.5px]">Intensity
            <input type="range" min={0.2} max={1} step={0.05} value={state.intensity} onChange={(e) => void setPrefs({ intensity: Number(e.target.value) })} className="w-48 accent-[#9d8cf2]" aria-label="Intensity" />
            <span className="font-mono text-[11px] text-muted">{Math.round(state.intensity * 100)}%</span>
          </label>
        </div>
      </Panel>

      <Panel title="Preview a scare" bodyClass="grid grid-cols-2 gap-2 p-4">
        {SCARES.map((s) => (
          <div key={s.id} className="flex items-center justify-between gap-3 rounded-lg bg-void p-3 shadow-rim">
            <div><div className="text-[13px]">{s.name}</div><div className="text-[11.5px] text-muted">{s.desc}</div></div>
            <Button size="sm" disabled={!haunting} onClick={() => preview(s.id)}>Preview</Button>
          </div>
        ))}
        <p className="col-span-2 text-[11.5px] text-faint">Any key or click ends a scare immediately. Reduced motion replaces movement with still frames.</p>
      </Panel>

      <Panel title="The campaign" bodyClass="space-y-3 p-4 text-[12.5px]">
        <div className="flex items-center justify-between">
          <span>{solved} of 12 fragments · <span className="font-mono tracking-[0.2em]">{recoveredName(state.solved)}</span>{state.solved.xiii ? ' · Room XIII open' : ''}{state.ending ? ` · ending: ${state.ending === 'rest' ? 'she rests' : 'she stayed'}` : ''}</span>
          {confirmReset ? (
            <span className="flex gap-2"><Button size="sm" onClick={() => setConfirmReset(false)}>Keep</Button><Button size="sm" variant="danger" onClick={() => { void reset(); setConfirmReset(false); }}>Reset progress</Button></span>
          ) : <Button size="sm" onClick={() => setConfirmReset(true)} disabled={!solved && !state.solved.xiii}>Reset campaign</Button>}
        </div>
        <p className="text-[11.5px] text-muted">Each page hides one fragment in the panel at the foot of the sidebar. The old terminal opens with Ctrl+`.</p>
        <Button size="sm" variant="quiet" onClick={() => void setPrefs({ level: 'off', jumpScares: false, audio: false })}>Turn the Haunting off completely</Button>
      </Panel>
    </>
  );
}
