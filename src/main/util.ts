import { createHash, randomUUID } from 'node:crypto';

export const now = (): number => Date.now();
export const newId = (prefix: string): string => `${prefix}_${randomUUID().replace(/-/g, '').slice(0, 20)}`;
export const sha256 = (data: string | Buffer): string => createHash('sha256').update(data).digest('hex');

/** Rough token estimate (~4 chars/token for English and code). Labelled as an estimate wherever shown. */
export const estimateTokens = (text: string): number => Math.ceil(text.length / 4);

export class SeanceError extends Error {
  constructor(public readonly code: string, message: string, public readonly recoverable = true) {
    super(message);
  }
}

export function truncate(text: string, max: number): string {
  return text.length <= max ? text : `${text.slice(0, max)}…`;
}

export const sleep = (ms: number, signal?: AbortSignal): Promise<void> =>
  new Promise((resolve, reject) => {
    const t = setTimeout(resolve, ms);
    signal?.addEventListener('abort', () => { clearTimeout(t); reject(new SeanceError('cancelled', 'Cancelled')); }, { once: true });
  });

/** Small typed event bus used for main -> renderer streaming. */
type Listener<T> = (payload: T) => void;
export class Emitter<Events extends object> {
  private listeners = new Map<keyof Events, Set<Listener<never>>>();
  on<K extends keyof Events>(event: K, fn: Listener<Events[K]>): () => void {
    const set = this.listeners.get(event) ?? new Set();
    set.add(fn as Listener<never>);
    this.listeners.set(event, set);
    return () => set.delete(fn as Listener<never>);
  }
  emit<K extends keyof Events>(event: K, payload: Events[K]): void {
    for (const fn of this.listeners.get(event) ?? []) (fn as Listener<Events[K]>)(payload);
  }
}
