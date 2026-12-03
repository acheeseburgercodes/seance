import type { IpcChannel, IpcEventName, IpcEvents, IpcInput, IpcOutputs, IpcResult } from '../shared/ipc';

declare global {
  interface Window {
    seance: {
      invoke<C extends IpcChannel>(channel: C, input?: IpcInput<C>): Promise<IpcResult<IpcOutputs[C]>>;
      on<K extends IpcEventName>(event: K, fn: (payload: IpcEvents[K]) => void): () => void;
      pathForFile(file: File): string;
    };
  }
}
export {};
