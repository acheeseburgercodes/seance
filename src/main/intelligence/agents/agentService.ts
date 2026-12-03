import { readFileSync, writeFileSync } from 'node:fs';
import type { AgentConfig } from '@shared/types';
import { agentConfigSchema, agentExportSchema } from '@shared/schemas';
import type { DB } from '../../database/db';
import { json } from '../../database/db';
import { SeanceError, newId, now } from '../../util';
import { DEFAULT_COVEN } from './coven';

export class AgentService {
  constructor(private readonly db: DB, private readonly exists: { runtime: (id: string) => boolean; provider: (id: string) => boolean }) {
    this.seed();
  }

  /** Inserts built-in agents that are missing; never overwrites user edits. */
  private seed(): void {
    const ins = this.db.prepare('INSERT OR IGNORE INTO agents (id, config, builtin, updated_at) VALUES (?,?,1,?)');
    for (const a of DEFAULT_COVEN) ins.run(a.id, JSON.stringify(a), now());
  }

  list(): AgentConfig[] {
    const rows = this.db.prepare('SELECT config FROM agents ORDER BY builtin DESC, updated_at').all() as Array<{ config: string }>;
    const order = DEFAULT_COVEN.map((a) => a.id);
    return rows.map((r) => json<AgentConfig>(r.config, {} as AgentConfig)).sort((a, b) => {
      const ia = order.indexOf(a.id), ib = order.indexOf(b.id);
      return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib);
    });
  }

  get(id: string): AgentConfig {
    const r = this.db.prepare('SELECT config FROM agents WHERE id = ?').get(id) as { config: string } | undefined;
    if (!r) throw new SeanceError('agent_missing', `Agent ${id} does not exist`);
    return json<AgentConfig>(r.config, {} as AgentConfig);
  }

  save(input: AgentConfig): AgentConfig {
    const a = agentConfigSchema.parse(input);
    if (!this.exists.runtime(a.runtimeId)) throw new SeanceError('runtime_missing', `Runtime ${a.runtimeId} is not configured`);
    if (a.providerId && !this.exists.provider(a.providerId)) throw new SeanceError('provider_missing', `Provider ${a.providerId} is not configured`);
    const existing = this.db.prepare('SELECT builtin FROM agents WHERE id = ?').get(a.id) as { builtin: number } | undefined;
    const builtin = existing ? existing.builtin === 1 : false;
    // Deterministic built-ins keep their mechanism; users can change their tools/permissions but not make them model-backed.
    const cfg: AgentConfig = { ...a, builtin, deterministic: builtin ? DEFAULT_COVEN.find((d) => d.id === a.id)?.deterministic ?? false : false };
    this.db.prepare('INSERT INTO agents (id, config, builtin, updated_at) VALUES (?,?,?,?) ON CONFLICT(id) DO UPDATE SET config = excluded.config, updated_at = excluded.updated_at')
      .run(cfg.id, JSON.stringify(cfg), builtin ? 1 : 0, now());
    return cfg;
  }

  delete(id: string): void {
    const a = this.get(id);
    if (a.builtin) throw new SeanceError('forbidden', 'Built-in agents can be disabled but not deleted');
    this.db.prepare('DELETE FROM agents WHERE id = ?').run(id);
  }

  duplicate(id: string): AgentConfig {
    const a = this.get(id);
    const copy: AgentConfig = { ...a, id: newId('agent'), name: `${a.name} (copy)`, builtin: false, deterministic: false };
    this.db.prepare('INSERT INTO agents (id, config, builtin, updated_at) VALUES (?,?,0,?)').run(copy.id, JSON.stringify(copy), now());
    return copy;
  }

  resetBuiltins(): AgentConfig[] {
    const upd = this.db.prepare('INSERT INTO agents (id, config, builtin, updated_at) VALUES (?,?,1,?) ON CONFLICT(id) DO UPDATE SET config = excluded.config, updated_at = excluded.updated_at');
    for (const a of DEFAULT_COVEN) {
      const prev = this.list().find((x) => x.id === a.id);
      upd.run(a.id, JSON.stringify({ ...a, providerId: prev?.providerId ?? null, modelId: prev?.modelId ?? null }), now());
    }
    return this.list();
  }

  /** Assigns a provider to every model-backed agent that has none (used by onboarding). */
  assignDefaultProvider(providerId: string, modelId: string | null): void {
    for (const a of this.list()) {
      if (!a.deterministic && !a.providerId && a.runtimeId === 'native') this.save({ ...a, providerId, modelId });
    }
  }

  exportTo(ids: string[], file: string): void {
    const agents = this.list().filter((a) => ids.includes(a.id)).map((a) => ({ ...a, providerId: null }));
    writeFileSync(file, JSON.stringify({ format: 'seance.agent/1', agents }, null, 2), 'utf8');
  }

  importFrom(file: string): { imported: number; errors: string[] } {
    const parsed = agentExportSchema.safeParse(JSON.parse(readFileSync(file, 'utf8')));
    if (!parsed.success) return { imported: 0, errors: parsed.error.issues.slice(0, 5).map((i) => `${i.path.join('.')}: ${i.message}`) };
    const errors: string[] = [];
    let imported = 0;
    for (const a of parsed.data.agents) {
      try {
        const id = this.list().some((x) => x.id === a.id) ? newId('agent') : a.id;
        const runtimeId = this.exists.runtime(a.runtimeId) ? a.runtimeId : 'native';
        this.db.prepare('INSERT INTO agents (id, config, builtin, updated_at) VALUES (?,?,0,?)').run(id, JSON.stringify({ ...a, id, runtimeId, providerId: null, builtin: false, deterministic: false }), now());
        imported++;
      } catch (e) {
        errors.push(`${a.name}: ${(e as Error).message}`);
      }
    }
    return { imported, errors };
  }
}
