import { clsx } from 'clsx';
import { useEffect, useState } from 'react';
import type { EssenceMode, UsageSummary } from '@shared/types';
import { call, fmtTokens, fmtUsd } from '../lib/api';
import { useApp } from '../stores/app';
import { useExec } from '../stores/executions';

const MODES: Array<{ id: EssenceMode; label: string; desc: string }> = [
  { id: 'earthbound', label: 'Earthbound', desc: 'Local intelligence only. No external model calls.' },
  { id: 'astral', label: 'Astral', desc: 'Local first; cloud only for providers you explicitly assign.' },
  { id: 'netherworld', label: 'Netherworld', desc: 'Cloud models, automatic fallbacks and autonomous Grand Séances.' },
];

/** The Essence Meter: operating mode plus real usage against configured budgets. */
export function EssenceMeter({ compact = false }: { compact?: boolean }) {
  const { settings, updateSettings } = useApp();
  const latestId = useExec((s) => s.latest);
  const [u, setU] = useState<UsageSummary | null>(null);
  useEffect(() => { void call('usage.summary').then(setU).catch(() => undefined); }, [latestId]);
  if (!settings) return null;
  const daily = settings.budgets.dailyUsd;
  const ratio = daily ? Math.min(1, (u?.today.costUsd ?? 0) / daily) : 0;

  if (compact) {
    return (
      <div className="flex items-center gap-2" title={`${MODES.find((m) => m.id === settings.essenceMode)?.desc}\nToday: ${fmtTokens((u?.today.inputTokens ?? 0) + (u?.today.outputTokens ?? 0))} tokens${u?.today.estimatedCost ? ' (some estimated)' : ''}, ${fmtUsd(u?.today.costUsd ?? 0)}${daily ? ` of ${fmtUsd(daily)}` : ''}`}>
        <select aria-label="Essence mode" value={settings.essenceMode} onChange={(e) => void updateSettings({ essenceMode: e.target.value as EssenceMode })}
          className="h-7 rounded-md bg-void px-2 text-[11px] uppercase tracking-wider text-violet-pale shadow-rim focus:outline-none">
          {MODES.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
        </select>
        <div className="relative h-7 w-7">
          <svg viewBox="0 0 28 28" className="h-7 w-7 -rotate-90">
            <circle cx="14" cy="14" r="11" stroke="#26262b" strokeWidth="2.5" fill="none" />
            <circle cx="14" cy="14" r="11" stroke={ratio > 0.85 ? '#E5727F' : '#b4a5ff'} strokeWidth="2.5" fill="none" strokeDasharray={`${ratio * 69} 69`} strokeLinecap="round" />
          </svg>
          <span className="absolute inset-0 flex items-center justify-center font-mono text-[8px] text-muted">{daily ? `${Math.round(ratio * 100)}` : '∞'}</span>
        </div>
      </div>
    );
  }
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-3 gap-2">
        {MODES.map((m) => (
          <button key={m.id} onClick={() => void updateSettings({ essenceMode: m.id })}
            className={clsx('rounded-lg p-3 text-left transition-all', settings.essenceMode === m.id ? 'bg-violet-deep/25 shadow-[inset_0_0_0_1px_#9d8cf2]' : 'bg-void shadow-rim hover:bg-surface')}>
            <div className="rite text-[11px] text-violet-pale">{m.label}</div>
            <div className="mt-1 text-[11px] leading-snug text-muted">{m.desc}</div>
          </button>
        ))}
      </div>
      {u && (
        <div className="grid grid-cols-2 gap-3 text-xs">
          <Stat label="Today" tokens={u.today.inputTokens + u.today.outputTokens} cost={u.today.costUsd} req={u.today.requests} est={u.today.estimatedCost} budget={daily} />
          <Stat label="This month" tokens={u.month.inputTokens + u.month.outputTokens} cost={u.month.costUsd} req={u.month.requests} est={u.month.estimatedCost} budget={settings.budgets.monthlyUsd} />
        </div>
      )}
      <p className="text-[11px] text-muted">Token counts come from provider reports where available; otherwise they are estimated (≈4 characters per token) and labelled. Costs are calculated only from prices you enter. SÉANCE cannot see remaining provider credits.</p>
    </div>
  );
}

function Stat({ label, tokens, cost, req, est, budget }: { label: string; tokens: number; cost: number; req: number; est: boolean; budget: number | null }) {
  return (
    <div className="rounded-lg bg-void p-3 shadow-rim">
      <div className="text-[10px] uppercase tracking-wider text-muted">{label}</div>
      <div className="mt-1 font-mono text-base text-moon">{fmtTokens(tokens)} <span className="text-[11px] text-muted">tokens</span></div>
      <div className="mt-0.5 text-[11px] text-muted">{req} requests · {fmtUsd(cost)}{est ? ' (incl. estimates)' : ''}{budget != null ? ` / ${fmtUsd(budget)} budget` : ''}</div>
    </div>
  );
}
