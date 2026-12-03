import type { AppSettings, ProviderConfig, UsageSummary } from '@shared/types';
import type { DB } from '../../database/db';
import { SeanceError } from '../../util';

const startOfDay = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d.getTime(); };
const startOfMonth = () => { const d = new Date(); d.setDate(1); d.setHours(0, 0, 0, 0); return d.getTime(); };

export interface UsageEntry {
  providerId: string; model: string; agentId: string | null; workspaceId: string | null; executionId: string | null;
  inputTokens: number; outputTokens: number; estimated: boolean; latencyMs: number | null; ok: boolean; error: string | null; paid: boolean;
}

/** Records every model call and enforces user-defined budgets before additional paid calls are made. */
export class UsageLedger {
  constructor(private readonly db: DB) {}

  costOf(p: ProviderConfig, input: number, output: number): number | null {
    if (!p.paid) return 0;
    if (!p.pricing) return null;
    return (input / 1e6) * p.pricing.inputPerM + (output / 1e6) * p.pricing.outputPerM;
  }

  record(p: ProviderConfig, e: UsageEntry): number | null {
    const cost = this.costOf(p, e.inputTokens, e.outputTokens);
    this.db
      .prepare(`INSERT INTO usage (ts, provider_id, model, agent_id, workspace_id, execution_id, input_tokens, output_tokens, cost_usd, estimated, latency_ms, ok, error, paid)
                VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`)
      .run(Date.now(), e.providerId, e.model, e.agentId, e.workspaceId, e.executionId, e.inputTokens, e.outputTokens, cost, e.estimated || (p.paid && !p.pricing) ? 1 : 0, e.latencyMs, e.ok ? 1 : 0, e.error, e.paid ? 1 : 0);
    return cost;
  }

  private spend(since: number, providerId?: string): { usd: number; tokens: number } {
    const row = this.db
      .prepare(`SELECT COALESCE(SUM(cost_usd),0) usd, COALESCE(SUM(input_tokens + output_tokens),0) tokens FROM usage WHERE ts >= ? AND paid = 1 ${providerId ? 'AND provider_id = ?' : ''}`)
      .get(...(providerId ? [since, providerId] : [since])) as { usd: number; tokens: number };
    return row;
  }

  /**
   * Throws a recoverable error when a paid call would exceed a configured budget.
   * Local providers are free and never blocked by spend budgets.
   */
  assertWithinBudget(p: ProviderConfig, settings: AppSettings, estimatedTokens: number): void {
    if (!p.paid) return;
    const day = this.spend(startOfDay());
    const month = this.spend(startOfMonth());
    const estCost = this.costOf(p, estimatedTokens, Math.min(p.maxOutputTokens, 2000)) ?? 0;
    const g = settings.budgets;
    if (g.dailyUsd != null && day.usd + estCost > g.dailyUsd) throw new SeanceError('budget_exhausted', `Daily budget of $${g.dailyUsd.toFixed(2)} would be exceeded (spent $${day.usd.toFixed(3)} today).`);
    if (g.monthlyUsd != null && month.usd + estCost > g.monthlyUsd) throw new SeanceError('budget_exhausted', `Monthly budget of $${g.monthlyUsd.toFixed(2)} would be exceeded.`);
    if (g.dailyTokens != null && day.tokens + estimatedTokens > g.dailyTokens) throw new SeanceError('budget_exhausted', `Daily token budget of ${g.dailyTokens} would be exceeded.`);
    const pd = this.spend(startOfDay(), p.id);
    const pm = this.spend(startOfMonth(), p.id);
    if (p.budget.dailyUsd != null && pd.usd + estCost > p.budget.dailyUsd) throw new SeanceError('budget_exhausted', `${p.name}: daily budget of $${p.budget.dailyUsd.toFixed(2)} reached.`);
    if (p.budget.monthlyUsd != null && pm.usd + estCost > p.budget.monthlyUsd) throw new SeanceError('budget_exhausted', `${p.name}: monthly budget of $${p.budget.monthlyUsd.toFixed(2)} reached.`);
    if (p.budget.dailyTokens != null && pd.tokens + estimatedTokens > p.budget.dailyTokens) throw new SeanceError('budget_exhausted', `${p.name}: daily token budget reached.`);
  }

  summary(providerNames: Map<string, string>): UsageSummary {
    const agg = (since: number) => {
      const r = this.db.prepare('SELECT COALESCE(SUM(input_tokens),0) i, COALESCE(SUM(output_tokens),0) o, COALESCE(SUM(cost_usd),0) c, COUNT(*) n, MAX(estimated) e FROM usage WHERE ts >= ?').get(since) as { i: number; o: number; c: number; n: number; e: number | null };
      return { inputTokens: r.i, outputTokens: r.o, costUsd: r.c, requests: r.n, estimatedCost: !!r.e };
    };
    const byProvider = (this.db.prepare(`SELECT provider_id, COUNT(*) n, SUM(input_tokens) i, SUM(output_tokens) o, COALESCE(SUM(cost_usd),0) c, SUM(1 - ok) f, AVG(latency_ms) l
                                          FROM usage WHERE ts >= ? GROUP BY provider_id`).all(startOfMonth()) as Array<{ provider_id: string; n: number; i: number; o: number; c: number; f: number; l: number | null }>)
      .map((r) => ({ providerId: r.provider_id, name: providerNames.get(r.provider_id) ?? r.provider_id, requests: r.n, inputTokens: r.i, outputTokens: r.o, costUsd: r.c, failures: r.f, avgLatencyMs: Math.round(r.l ?? 0) }));
    const byAgent = (this.db.prepare('SELECT agent_id, COUNT(*) n, SUM(input_tokens + output_tokens) t FROM usage WHERE ts >= ? AND agent_id IS NOT NULL GROUP BY agent_id').all(startOfMonth()) as Array<{ agent_id: string; n: number; t: number }>)
      .map((r) => ({ agentId: r.agent_id, requests: r.n, tokens: r.t }));
    return { today: agg(startOfDay()), month: agg(startOfMonth()), byProvider, byAgent };
  }
}
