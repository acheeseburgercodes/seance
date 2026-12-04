// The Haunting: optional, offline, isolated from all workspace data.
export type HorrorLevel = 'off' | 'atmosphere' | 'haunted' | 'nightmare';
export type ScareId = 'reflection' | 'corridor' | 'static' | 'knock';
export type Ending = 'rest' | 'stay';

export interface HorrorPrefs {
  /** True once the user has made the first-run choice. Nothing horror-related renders before that. */
  consented: boolean;
  level: HorrorLevel;
  jumpScares: boolean;
  audio: boolean;
  spatialAudio: boolean;
  /** Rapid light changes. Off by default for photosensitivity. */
  flashing: boolean;
  intensity: number; // 0..1
}

export interface HorrorState extends HorrorPrefs {
  solved: Record<string, number>; // mysteryId -> timestamp
  scaresSeen: Record<string, number>;
  lastScareAt: number | null;
  ending: Ending | null;
  version: 1;
}

export const DEFAULT_HORROR: HorrorState = {
  consented: false, level: 'off', jumpScares: false, audio: false, spatialAudio: false, flashing: false, intensity: 0.7,
  solved: {}, scaresSeen: {}, lastScareAt: null, ending: null, version: 1,
};

/** How present the Watcher is: 0 absent … 4 always near. Rest ending quiets her. */
export function watcherStage(s: Pick<HorrorState, 'solved' | 'ending' | 'level'>): 0 | 1 | 2 | 3 | 4 {
  if (s.level === 'off' || s.level === 'atmosphere') return 0;
  if (s.ending === 'rest') return 1;
  const n = Object.keys(s.solved).filter((k) => k !== 'xiii').length;
  const base = n === 0 ? 1 : n < 4 ? 2 : n < 8 ? 3 : 4;
  return (s.level === 'nightmare' ? Math.min(4, base + 1) : base) as 0 | 1 | 2 | 3 | 4;
}

export const mysteriesEnabled = (s: Pick<HorrorPrefs, 'consented' | 'level'>) => s.consented && (s.level === 'haunted' || s.level === 'nightmare');
export const atmosphereEnabled = (s: Pick<HorrorPrefs, 'consented' | 'level'>) => s.consented && s.level !== 'off';
