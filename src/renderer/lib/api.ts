import type { IpcChannel, IpcEventName, IpcEvents, IpcInput, IpcOutputs } from '@shared/ipc';

export class ApiError extends Error {
  constructor(public readonly code: string, message: string) { super(message); }
}

/** Typed call into the main process. Throws ApiError with the main process's message on failure. */
export async function call<C extends IpcChannel>(channel: C, input?: IpcInput<C>): Promise<IpcOutputs[C]> {
  const r = await window.seance.invoke(channel, input);
  if (!r.ok) throw new ApiError(r.error.code, r.error.message);
  return r.data;
}

export function on<K extends IpcEventName>(event: K, fn: (p: IpcEvents[K]) => void): () => void {
  return window.seance.on(event, fn);
}

export const fmtTokens = (n: number) => (n >= 1e6 ? `${(n / 1e6).toFixed(2)}M` : n >= 1e3 ? `${(n / 1e3).toFixed(1)}k` : String(n));
export const fmtUsd = (n: number) => (n === 0 ? '$0' : n < 0.01 ? `$${n.toFixed(4)}` : `$${n.toFixed(2)}`);
export const fmtAgo = (t: number | null) => {
  if (!t) return 'never';
  const s = (Date.now() - t) / 1000;
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  return `${Math.floor(s / 86400)} d ago`;
};
