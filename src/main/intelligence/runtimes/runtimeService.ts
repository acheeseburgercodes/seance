import type { z } from 'zod';
import type { runtimeInputSchema } from '@shared/schemas';
import type { RuntimeConfig, RuntimeHealth } from '@shared/types';
import type { DB } from '../../database/db';
import { json } from '../../database/db';
import type { DisclosureLog } from '../../security/disclosure';
import type { Vault } from '../../security/vault';
import { SeanceError, newId, now } from '../../util';
import { ExternalRuntime } from './external';
import { HermesRuntime } from './hermes';
import type { NativeRuntime } from './native';
import type { AgentRuntime } from './types';

export const NATIVE_RUNTIME: RuntimeConfig = { id: 'native', type: 'native', name: 'Native SÉANCE', baseUrl: '', profile: null, enabled: true, hasCredential: false, timeoutMs: 600_000, createdAt: 0 };

/** Registry of agent runtimes. New frameworks plug in by implementing AgentRuntime; nothing else changes. */
export class RuntimeService {
  private instances = new Map<string, AgentRuntime>();

  constructor(private readonly db: DB, private readonly vault: Vault, private readonly disclosures: DisclosureLog, private readonly native: NativeRuntime) {}

  list(): RuntimeConfig[] {
    const rows = this.db.prepare('SELECT id, config FROM runtimes ORDER BY created_at').all() as Array<{ id: string; config: string }>;
    return [NATIVE_RUNTIME, ...rows.map((r) => ({ ...json<RuntimeConfig>(r.config, {} as RuntimeConfig), id: r.id, hasCredential: this.vault.has(`runtime:${r.id}`) }))];
  }

  config(id: string): RuntimeConfig {
    const c = this.list().find((r) => r.id === id);
    if (!c) throw new SeanceError('runtime_missing', `Runtime ${id} is not configured`);
    return c;
  }

  save(input: z.infer<typeof runtimeInputSchema>): RuntimeConfig {
    const id = input.id && input.id !== 'native' ? input.id : newId(input.type === 'hermes' ? 'hermes' : 'ext');
    const existing = this.list().find((r) => r.id === id);
    const { apiKey, ...rest } = input;
    const cfg: RuntimeConfig = { ...rest, id, hasCredential: false, createdAt: existing?.createdAt ?? now() };
    this.db.prepare('INSERT INTO runtimes (id, config, created_at) VALUES (?,?,?) ON CONFLICT(id) DO UPDATE SET config = excluded.config').run(id, JSON.stringify(cfg), cfg.createdAt);
    if (apiKey !== undefined) this.vault.set(`runtime:${id}`, apiKey.trim());
    void this.instances.get(id)?.dispose();
    this.instances.delete(id);
    return this.config(id);
  }

  delete(id: string): void {
    if (id === 'native') throw new SeanceError('forbidden', 'The native runtime cannot be removed');
    void this.instances.get(id)?.dispose();
    this.instances.delete(id);
    this.db.prepare('DELETE FROM runtimes WHERE id = ?').run(id);
    this.vault.delete(`runtime:${id}`);
  }

  get(id: string): AgentRuntime {
    if (id === 'native') return this.native;
    let inst = this.instances.get(id);
    if (!inst) {
      const cfg = this.config(id);
      if (!cfg.enabled) throw new SeanceError('runtime_disabled', `${cfg.name} is disabled`);
      const key = () => this.vault.get(`runtime:${id}`);
      inst = cfg.type === 'hermes' ? new HermesRuntime(cfg, key, this.disclosures) : new ExternalRuntime(cfg, key, this.disclosures);
      this.instances.set(id, inst);
    }
    return inst;
  }

  async test(id: string): Promise<RuntimeHealth> {
    try {
      return await this.get(id).health();
    } catch (e) {
      return { runtimeId: id, ok: false, status: 'error', version: null, latencyMs: null, capabilities: {}, profiles: [], message: (e as Error).message, checkedAt: Date.now() };
    }
  }
}
