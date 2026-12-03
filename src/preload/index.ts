import { contextBridge, ipcRenderer, webUtils } from 'electron';
import type { IpcChannel, IpcEventName, IpcEvents, IpcInput, IpcOutputs, IpcResult } from '@shared/ipc';
import { IPC_EVENT_PREFIX, IPC_INVOKE } from '@shared/ipcConstants';

const EVENTS: IpcEventName[] = ['exec.event', 'index.progress', 'ollama.pull', 'files.changed'];

/**
 * The only bridge between the sandboxed renderer and the main process. It exposes a single typed invoke
 * function and a fixed set of event subscriptions; no Node APIs, no arbitrary channels.
 */
const api = {
  invoke<C extends IpcChannel>(channel: C, input?: IpcInput<C>): Promise<IpcResult<IpcOutputs[C]>> {
    return ipcRenderer.invoke(IPC_INVOKE, channel, input);
  },
  on<K extends IpcEventName>(event: K, fn: (payload: IpcEvents[K]) => void): () => void {
    if (!EVENTS.includes(event)) throw new Error('Unknown event');
    const listener = (_e: unknown, payload: IpcEvents[K]) => fn(payload);
    ipcRenderer.on(`${IPC_EVENT_PREFIX}${event}`, listener);
    return () => { ipcRenderer.removeListener(`${IPC_EVENT_PREFIX}${event}`, listener); };
  },
  /** Resolves the real path of a file dropped onto the window (drag-and-drop import). */
  pathForFile(file: File): string {
    return webUtils.getPathForFile(file);
  },
};

contextBridge.exposeInMainWorld('seance', api);
export type SeanceApi = typeof api;
