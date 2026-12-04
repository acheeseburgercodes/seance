import type { DB } from '../database/db';
import { json } from '../database/db';
import { attemptSolve, type SolveResult } from '@shared/horror/mysteries';
import { DEFAULT_HORROR, type Ending, type HorrorPrefs, type HorrorState, type ScareId } from '@shared/horror/types';

/**
 * Persistence for the Haunting. It touches exactly one row (`settings.key = 'horror'`) and nothing else,
 * so fictional events can never alter workspace data, memory, providers or executions.
 */
export class HorrorStore {
  constructor(private readonly db: DB) {}

  get(): HorrorState {
    const row = this.db.prepare("SELECT value FROM settings WHERE key = 'horror'").get() as { value: string } | undefined;
    const stored = json<Partial<HorrorState>>(row?.value, {});
    return { ...DEFAULT_HORROR, ...stored, solved: { ...(stored.solved ?? {}) }, scaresSeen: { ...(stored.scaresSeen ?? {}) }, version: 1 };
  }

  private put(s: HorrorState): HorrorState {
    this.db.prepare("INSERT INTO settings (key, value) VALUES ('horror', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run(JSON.stringify(s));
    return s;
  }

  setPrefs(patch: Partial<HorrorPrefs>): HorrorState {
    const next = { ...this.get(), ...patch };
    // Turning the Haunting off also turns off everything that could startle.
    if (next.level === 'off' || next.level === 'atmosphere') next.jumpScares = false;
    if (!next.audio) next.spatialAudio = false;
    return this.put(next);
  }

  solve(id: string, answer: string, now = Date.now()): SolveResult & { state: HorrorState } {
    const s = this.get();
    if (!s.consented || (s.level !== 'haunted' && s.level !== 'nightmare')) return { ok: false, reason: 'locked', state: s };
    const r = attemptSolve(id, answer, s.solved);
    if (r.reason === 'solved') s.solved[id] = now;
    return { ...r, state: r.reason === 'solved' ? this.put(s) : s };
  }

  scareShown(id: ScareId, now = Date.now()): HorrorState {
    const s = this.get();
    s.scaresSeen[id] = now;
    s.lastScareAt = now;
    return this.put(s);
  }

  setEnding(ending: Ending): HorrorState {
    const s = this.get();
    if (!s.solved.xiii) return s;
    return this.put({ ...s, ending });
  }

  /** Clears campaign progress but keeps the user's consent and preferences. */
  reset(): HorrorState {
    const s = this.get();
    return this.put({ ...s, solved: {}, scaresSeen: {}, lastScareAt: null, ending: null });
  }
}
