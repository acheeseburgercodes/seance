import { LruCache } from './cache';
import { formatError } from './server';

interface Entry { value: string; expiresAt: number | null }

/** The authoritative store. Reads go through the LRU cache first. */
export class Store {
  private readonly data = new Map<string, Entry>();
  private readonly cache = new LruCache<string, string>(128);

  set(key: string, value: string, ttlMs?: number): void {
    this.data.set(key, { value, expiresAt: ttlMs ? Date.now() + ttlMs : null });
    this.cache.set(key, value);
  }

  get(key: string): string | null {
    const cached = this.cache.get(key);
    if (cached !== undefined && !this.isExpired(key)) return cached;
    const entry = this.data.get(key);
    if (!entry || this.isExpired(key)) return null;
    this.cache.set(key, entry.value);
    return entry.value;
  }

  delete(key: string): boolean {
    this.cache.delete(key);
    return this.data.delete(key);
  }

  private isExpired(key: string): boolean {
    const e = this.data.get(key);
    if (!e || e.expiresAt === null) return false;
    if (Date.now() < e.expiresAt) return false;
    this.data.delete(key);
    this.cache.delete(key);
    return true;
  }

  describeFailure(err: unknown): string {
    return formatError(err);
  }
}
