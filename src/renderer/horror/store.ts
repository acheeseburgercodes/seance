import { create } from 'zustand';
import type { Ambient } from '@shared/horror/director';
import type { Mystery, SolveResult } from '@shared/horror/mysteries';
import { mysteryById } from '@shared/horror/mysteries';
import type { HorrorPrefs, HorrorState, ScareId } from '@shared/horror/types';
import { call } from '../lib/api';

/**
 * Renderer side of the Haunting. Everything here is fictional and kept apart from workspace stores:
 * it never reads or writes execution, provider, file or memory state.
 */
interface HorrorStore {
  state: HorrorState | null;
  scare: { id: ScareId; preview: boolean } | null;
  ambient: { kind: Ambient; at: number } | null;
  journal: { mystery: Mystery; fresh: boolean } | null;
  terminalOpen: boolean;
  sessionScares: number;
  lastAmbientAt: number | null;
  load: () => Promise<void>;
  setPrefs: (p: Partial<HorrorPrefs>) => Promise<void>;
  solve: (id: string, answer: string) => Promise<SolveResult>;
  startScare: (id: ScareId, preview?: boolean) => void;
  endScare: () => void;
  setAmbient: (a: Ambient | null) => void;
  openJournal: (id: string) => void;
  closeJournal: () => void;
  setTerminal: (open: boolean) => void;
  setEnding: (e: 'rest' | 'stay') => Promise<void>;
  reset: () => Promise<void>;
}

export const useHorror = create<HorrorStore>((set, get) => ({
  state: null,
  scare: null,
  ambient: null,
  journal: null,
  terminalOpen: false,
  sessionScares: 0,
  lastAmbientAt: null,
  load: async () => set({ state: await call('horror.get') }),
  setPrefs: async (p) => set({ state: await call('horror.prefs', p) }),
  solve: async (id, answer) => {
    const r = await call('horror.solve', { id, answer });
    set({ state: r.state });
    const m = mysteryById(id);
    if (r.ok && m) set({ journal: { mystery: m, fresh: r.reason === 'solved' } });
    return r;
  },
  startScare: (id, preview = false) => {
    if (get().scare) return;
    set((s) => ({ scare: { id, preview }, sessionScares: preview ? s.sessionScares : s.sessionScares + 1 }));
    if (!preview) void call('horror.scareShown', { id }).then((state) => set({ state })).catch(() => undefined);
  },
  endScare: () => set({ scare: null }),
  setAmbient: (a) => set(a ? { ambient: { kind: a, at: Date.now() }, lastAmbientAt: Date.now() } : { ambient: null }),
  openJournal: (id) => { const m = mysteryById(id); if (m) set({ journal: { mystery: m, fresh: false } }); },
  closeJournal: () => set({ journal: null }),
  setTerminal: (terminalOpen) => set({ terminalOpen }),
  setEnding: async (ending) => set({ state: await call('horror.ending', { ending }) }),
  reset: async () => set({ state: await call('horror.reset', { confirm: true }) }),
}));
