import { create } from 'zustand';
import type { AgentConfig, AppSettings, IndexProgress, ProviderConfig, RuntimeConfig, Workspace } from '@shared/types';
import { call } from '../lib/api';

export type Page =
  | 'threshold' | 'crypt' | 'ritual' | 'coven' | 'forge' | 'soulmap' | 'grimoire' | 'athenaeum' | 'trial' | 'resurrection' | 'gateway' | 'settings' | 'room13';

export interface Toast { id: number; kind: 'info' | 'error' | 'success'; text: string }
export interface OpenTarget { relPath: string; line?: number; endLine?: number; page?: number }

interface AppState {
  page: Page;
  settings: AppSettings | null;
  workspaces: Workspace[];
  workspace: Workspace | null;
  agents: AgentConfig[];
  providers: ProviderConfig[];
  runtimes: RuntimeConfig[];
  index: Record<string, IndexProgress>;
  toasts: Toast[];
  paletteOpen: boolean;
  openTarget: OpenTarget | null;
  forgeAgentId: string | null;
  conversationId: string | null;
  conceptId: string | null;
  /** Crypt tabs live in the store so they survive a remount of the page. */
  cryptTabs: string[];
  cryptActive: string | null;
  setCrypt: (tabs: string[], active: string | null) => void;
  go: (p: Page) => void;
  toast: (text: string, kind?: Toast['kind']) => void;
  dismiss: (id: number) => void;
  setPalette: (open: boolean) => void;
  refresh: () => Promise<void>;
  refreshAgents: () => Promise<void>;
  refreshProviders: () => Promise<void>;
  updateSettings: (patch: Parameters<typeof call<'settings.update'>>[1]) => Promise<void>;
  openWorkspace: (id: string, page?: Page) => Promise<void>;
  openSource: (t: OpenTarget) => void;
  setIndex: (p: IndexProgress) => void;
  editAgent: (id: string | null) => void;
  setConversation: (id: string | null) => void;
  setConcept: (id: string | null) => void;
}

let toastId = 0;

export const useApp = create<AppState>((set, get) => ({
  page: 'threshold',
  settings: null,
  workspaces: [],
  workspace: null,
  agents: [],
  providers: [],
  runtimes: [],
  index: {},
  toasts: [],
  paletteOpen: false,
  openTarget: null,
  forgeAgentId: null,
  conversationId: null,
  conceptId: null,
  cryptTabs: [],
  cryptActive: null,
  setCrypt: (cryptTabs, cryptActive) => set({ cryptTabs, cryptActive }),
  go: (page) => {
    set({ page });
    const ws = get().workspace;
    if (ws) void call('ws.saveState', { workspaceId: ws.id, state: { openFile: get().openTarget?.relPath ?? null, line: get().openTarget?.line ?? null, conversationId: get().conversationId, conceptId: get().conceptId, page } }).catch(() => undefined);
  },
  toast: (text, kind = 'info') => {
    const id = ++toastId;
    set((s) => ({ toasts: [...s.toasts.slice(-3), { id, kind, text }] }));
    setTimeout(() => get().dismiss(id), kind === 'error' ? 8000 : 4000);
  },
  dismiss: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),
  setPalette: (paletteOpen) => set({ paletteOpen }),
  refresh: async () => {
    const [settings, workspaces, agents, providers, runtimes] = await Promise.all([call('settings.get'), call('ws.list'), call('agents.list'), call('providers.list'), call('runtimes.list')]);
    set({ settings, workspaces, agents, providers, runtimes });
  },
  refreshAgents: async () => set({ agents: await call('agents.list') }),
  refreshProviders: async () => {
    const [providers, runtimes, agents] = await Promise.all([call('providers.list'), call('runtimes.list'), call('agents.list')]);
    set({ providers, runtimes, agents });
  },
  updateSettings: async (patch) => set({ settings: await call('settings.update', patch) }),
  openWorkspace: async (id, page) => {
    const ws = await call('ws.open', { id });
    const [workspaces, index] = await Promise.all([call('ws.list'), call('index.status', { workspaceId: id })]);
    set((s) => ({ workspace: ws, workspaces, index: { ...s.index, [id]: index }, openTarget: null, conversationId: null, conceptId: null, cryptTabs: [], cryptActive: null }));
    const target: Page = page ?? (ws.type === 'concept' || ws.type === 'academic' ? 'athenaeum' : 'crypt');
    set({ page: target });
  },
  openSource: (t) => set({ openTarget: t, page: 'crypt' }),
  setIndex: (p) => set((s) => ({ index: { ...s.index, [p.workspaceId]: p } })),
  editAgent: (forgeAgentId) => set({ forgeAgentId, page: 'forge' }),
  setConversation: (conversationId) => set({ conversationId }),
  setConcept: (conceptId) => set({ conceptId }),
}));

export async function attempt<T>(fn: () => Promise<T>, success?: string): Promise<T | undefined> {
  try {
    const r = await fn();
    if (success) useApp.getState().toast(success, 'success');
    return r;
  } catch (e) {
    useApp.getState().toast((e as Error).message, 'error');
    return undefined;
  }
}
