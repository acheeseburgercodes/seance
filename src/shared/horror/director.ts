// The Horror Director: a pure decision function. The renderer supplies the live context; tests supply their own.
import type { HorrorState, ScareId } from './types';
import { watcherStage } from './types';

export interface DirectorContext {
  now: number;
  page: string;
  idleMs: number;
  windowVisible: boolean;
  executionRunning: boolean;
  indexing: boolean;
  dialogOpen: boolean;
  typing: boolean;
  sessionScares: number;
  reducedMotion: boolean;
}

export type Blocker =
  | 'disabled' | 'no_consent' | 'scares_off' | 'busy_execution' | 'busy_indexing' | 'dialog' | 'typing' | 'hidden'
  | 'protected_page' | 'not_idle' | 'cooldown' | 'session_cap' | 'chance';

export type Decision = { scare: ScareId } | { blocked: Blocker };

/** Pages where nothing may ever jump out: configuration, credentials, assessments. */
export const PROTECTED_PAGES = new Set(['gateway', 'settings', 'trial', 'forge']);

export const TUNING = {
  haunted: { idleMs: 45_000, cooldownMs: 25 * 60_000, sessionCap: 2, chance: 0.18 },
  nightmare: { idleMs: 25_000, cooldownMs: 9 * 60_000, sessionCap: 5, chance: 0.4 },
} as const;

/** Conditions that block any horror event, ambient or scare: never compete with real work. */
export function busyBlocker(c: DirectorContext): Blocker | null {
  if (!c.windowVisible) return 'hidden';
  if (c.executionRunning) return 'busy_execution';
  if (c.indexing) return 'busy_indexing';
  if (c.dialogOpen) return 'dialog';
  if (c.typing) return 'typing';
  return null;
}

/** Which scares the campaign has earned: the stronger ones only appear once she is nearer. */
export function scarePool(s: HorrorState): ScareId[] {
  const stage = watcherStage(s);
  const pool: ScareId[] = ['knock'];
  if (stage >= 2) pool.push('reflection');
  if (stage >= 3) pool.push('static');
  if (stage >= 4) pool.push('corridor');
  return pool;
}

/** Decide whether a scare may start now. `rng` must return [0,1). Deterministic for a given rng. */
export function decideScare(s: HorrorState, c: DirectorContext, rng: () => number): Decision {
  if (s.level !== 'haunted' && s.level !== 'nightmare') return { blocked: 'disabled' };
  if (!s.consented) return { blocked: 'no_consent' };
  if (!s.jumpScares) return { blocked: 'scares_off' };
  const busy = busyBlocker(c);
  if (busy) return { blocked: busy };
  if (PROTECTED_PAGES.has(c.page)) return { blocked: 'protected_page' };
  const t = TUNING[s.level];
  if (c.idleMs < t.idleMs) return { blocked: 'not_idle' };
  if (s.lastScareAt && c.now - s.lastScareAt < t.cooldownMs) return { blocked: 'cooldown' };
  if (c.sessionScares >= t.sessionCap) return { blocked: 'session_cap' };
  if (rng() >= t.chance * (0.5 + s.intensity / 2)) return { blocked: 'chance' };
  const pool = scarePool(s);
  // Prefer scares not seen yet, then the least recently seen.
  const ordered = [...pool].sort((a, b) => (s.scaresSeen[a] ?? 0) - (s.scaresSeen[b] ?? 0));
  const unseen = ordered.filter((x) => !s.scaresSeen[x]);
  const choices = unseen.length ? unseen : ordered.slice(0, 2);
  return { scare: choices[Math.min(choices.length - 1, Math.floor(rng() * choices.length))]! };
}

/** An explicit preview from Settings: ignores toggles and cooldown, never the busy checks. */
export function decidePreview(c: DirectorContext, scare: ScareId): Decision {
  const busy = busyBlocker({ ...c, dialogOpen: false, typing: false });
  return busy ? { blocked: busy } : { scare };
}

export type Ambient = 'shadow' | 'reflection' | 'eyes' | 'whisper' | 'flicker';

/** Ambient manifestations: quiet, non-blocking, no input capture. Roughly one every few minutes. */
export function decideAmbient(s: HorrorState, c: DirectorContext, rng: () => number, lastAmbientAt: number | null): Ambient | null {
  if (!s.consented || s.level === 'off') return null;
  if (busyBlocker(c)) return null;
  const stage = watcherStage(s);
  const gap = s.level === 'nightmare' ? 60_000 : s.level === 'haunted' ? 150_000 : 240_000;
  if (lastAmbientAt && c.now - lastAmbientAt < gap) return null;
  if (c.idleMs < 8_000) return null;
  const pool: Ambient[] = ['flicker'];
  if (stage >= 1) pool.push('whisper');
  if (stage >= 2) pool.push('reflection', 'shadow');
  if (stage >= 3) pool.push('eyes');
  if (s.level === 'atmosphere') return rng() < 0.3 ? 'flicker' : null;
  if (rng() > 0.5) return null;
  return pool[Math.floor(rng() * pool.length)]!;
}

/** Seeded generator for reproducible sequences (tests, replays). */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
