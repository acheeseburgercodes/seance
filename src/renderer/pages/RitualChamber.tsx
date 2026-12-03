import { CircleStop } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import type { ExecutionEvent, ExecutionSummary } from '@shared/types';
import { Markdown } from '../components/Markdown';
import { AgentSigil } from '../components/Sigil';
import { Badge, Button, Empty, Tabs } from '../components/ui';
import { AskPanel } from '../features/ask/AskPanel';
import { Constellation } from '../features/ritual/Constellation';
import { RitualBuilder } from '../features/ritual/RitualBuilder';
import { call, fmtAgo, fmtTokens, fmtUsd } from '../lib/api';
import { useApp } from '../stores/app';
import { useExec } from '../stores/executions';

export default function RitualChamber() {
  const { workspace, agents, settings, openSource } = useApp();
  const { byId, latest, load } = useExec();
  const [tab, setTab] = useState<'chamber' | 'timeline' | 'builder'>('chamber');
  const [history, setHistory] = useState<ExecutionSummary[]>([]);
  const [viewId, setViewId] = useState<string | null>(null);
  const id = viewId ?? latest;
  const v = id ? byId[id] ?? null : null;

  useEffect(() => { if (workspace) void call('exec.list', { workspaceId: workspace.id }).then(setHistory); }, [workspace, v?.status]);
  useEffect(() => { const h = () => setTab('builder'); window.addEventListener('seance:ritual-builder', h); return () => window.removeEventListener('seance:ritual-builder', h); }, []);
  const pick = async (eid: string) => { if (!byId[eid]) load(eid, await call('exec.events', { id: eid })); setViewId(eid); };

  const supervisor = useMemo(() => {
    const planAgents = v?.plan?.steps.map((s) => s.agentId) ?? [];
    return planAgents.find((a) => agents.find((x) => x.id === a)?.capabilities.includes('supervise')) ?? settings?.defaultSupervisorId ?? 'medium';
  }, [v?.plan, agents, settings]);

  if (!workspace) return <Empty title="Open a workspace to hold a séance" />;
  return (
    <div className="flex h-full flex-col">
      <div className="flex h-11 shrink-0 items-center gap-3 border-b hairline px-4">
        <Tabs value={tab} onChange={setTab} items={[{ id: 'chamber', label: 'Chamber' }, { id: 'timeline', label: 'Timeline' }, { id: 'builder', label: 'Ritual Builder' }]} />
        <div className="flex-1" />
        {v && tab !== 'builder' && (
          <>
            <span className="max-w-[340px] truncate text-xs text-muted">{v.request}</span>
            <Badge tone={v.status === 'completed' ? 'ok' : v.status === 'running' ? 'violet' : v.status === 'failed' ? 'bad' : 'warn'}>{v.status}</Badge>
            <span className="font-mono text-[11px] text-muted" title="Provider-reported where available; otherwise estimated">{fmtTokens(v.tokens.input)} in · {fmtTokens(v.tokens.output)} out{v.tokens.estimated ? ' (est.)' : ''} · {v.tokens.unknownCost ? 'cost unknown' : fmtUsd(v.tokens.cost)}</span>
            {v.status === 'running' && <Button size="sm" variant="danger" onClick={() => void call('exec.cancel', { id: v.id })}><CircleStop size={12} /> Cancel</Button>}
          </>
        )}
      </div>
      {tab === 'builder' ? <div className="min-h-0 flex-1"><RitualBuilder /></div> : (
        <div className="flex min-h-0 flex-1">
          <aside className="flex w-[380px] shrink-0 flex-col border-r hairline bg-void/40"><AskPanel compact /></aside>
          <section className="flex min-w-0 flex-1 flex-col">
            {tab === 'chamber' ? (
              <div className="flex min-h-0 flex-1">
                <div className="min-w-0 flex-1 p-2"><Constellation v={v} agents={agents} supervisorId={supervisor} /></div>
                <div className="w-[360px] shrink-0 overflow-auto border-l hairline p-3">
                  <h3 className="rite mb-2 text-[10.5px] text-violet-pale/80">Entities</h3>
                  {v?.plan?.rationale && <p className="script mb-3 text-[14px] italic text-muted">{v.plan.rationale} <span className="not-italic text-[11px]">({v.plan.source} plan)</span></p>}
                  <div className="space-y-2">
                    {v?.plan?.steps.map((s) => {
                      const sv = v.steps[s.id];
                      const a = agents.find((x) => x.id === s.agentId);
                      if (!sv) return null;
                      return (
                        <details key={s.id} className="rounded-lg bg-void p-2.5 shadow-rim" open={sv.state === 'active'}>
                          <summary className="flex cursor-pointer list-none items-center gap-2">
                            {a && <AgentSigil avatar={a.avatar} accent={a.accent} state={sv.state} size={26} />}
                            <div className="min-w-0 flex-1"><div className="truncate text-[12.5px]">{a?.name ?? s.agentId}</div><div className="truncate text-[11px] text-muted">{sv.task}</div></div>
                            <span className="font-mono text-[10px] text-muted">{sv.endedAt && sv.startedAt ? `${((sv.endedAt - sv.startedAt) / 1000).toFixed(1)}s` : ''}</span>
                          </summary>
                          <div className="mt-2 space-y-1 text-[11px]">
                            {sv.tools.map((t, i) => <div key={i} className="font-mono text-muted"><span className={t.ok === false ? 'text-bad' : 'text-violet-pale'}>{t.done ? '✓' : '…'} {t.tool}</span> {t.preview ?? t.args}</div>)}
                            {sv.subagents.map((sa) => <div key={sa.childId} className="text-muted">↳ subagent {sa.childId.slice(0, 10)}: {sa.task} {sa.status ? `— ${sa.status}: ${sa.summary}` : '…'}</div>)}
                            {sv.evidence.length > 0 && <div className="flex flex-wrap gap-1 pt-1">{sv.evidence.slice(0, 12).map((r, i) => <button key={i} className="cite" onClick={() => openSource({ relPath: r.relPath, line: r.startLine, endLine: r.endLine, page: r.page })}>{r.relPath.split('/').pop()}{r.startLine ? `:${r.startLine}` : ''}</button>)}</div>}
                            {sv.error && <div className="text-bad">{sv.error}</div>}
                            {(sv.tokens.input > 0) && <div className="text-muted">{fmtTokens(sv.tokens.input)} in · {fmtTokens(sv.tokens.output)} out{sv.tokens.estimated ? ' (est.)' : ''}</div>}
                          </div>
                        </details>
                      );
                    })}
                    {!v && <p className="text-xs text-muted">No séance yet in this session.</p>}
                  </div>
                  {v?.answer && v.status !== 'running' && (
                    <div className="mt-4 border-t hairline pt-3">
                      <h3 className="rite mb-2 text-[10.5px] text-violet-pale/80">Synthesised answer</h3>
                      <Markdown text={v.answer} citations={v.citations} onCite={(r) => openSource({ relPath: r.relPath, line: r.startLine, endLine: r.endLine, page: r.page })} />
                    </div>
                  )}
                </div>
              </div>
            ) : (
              <Timeline events={v?.timeline ?? []} />
            )}
            <div className="flex h-24 shrink-0 gap-2 overflow-x-auto border-t hairline p-2">
              {history.slice(0, 30).map((h) => (
                <button key={h.id} onClick={() => void pick(h.id)} className={`w-52 shrink-0 rounded-md p-2 text-left shadow-rim ${h.id === id ? 'bg-violet-deep/20' : 'bg-void hover:bg-surface'}`}>
                  <div className="line-clamp-2 text-[11.5px]">{h.request}</div>
                  <div className="mt-1 flex gap-1.5 text-[10px] text-muted"><span>{h.mode}</span><span>{h.status}</span><span>{fmtAgo(h.startedAt)}</span></div>
                </button>
              ))}
            </div>
          </section>
        </div>
      )}
    </div>
  );
}

/** Accessible alternative to the constellation: every persisted event in order. */
function Timeline({ events }: { events: ExecutionEvent[] }) {
  const agents = useApp((s) => s.agents);
  const name = (id: string) => agents.find((a) => a.id === id)?.name ?? id;
  const t0 = events[0]?.ts ?? 0;
  const describe = (e: ExecutionEvent): string => {
    switch (e.type) {
      case 'execution.started': return `Séance began (${e.mode})`;
      case 'plan.ready': return `Plan (${e.plan.source}): ${e.plan.steps.map((s) => name(s.agentId)).join(' → ')}`;
      case 'step.queued': return `${name(e.agentId)} queued: ${e.task}`;
      case 'step.started': return `${name(e.agentId)} started`;
      case 'tool.started': return `${name(e.agentId)} → ${e.tool} ${e.args}`;
      case 'tool.completed': return `${name(e.agentId)} ← ${e.tool} ${e.ok ? 'ok' : 'failed'} (${e.durationMs} ms): ${e.preview}`;
      case 'evidence': return `${name(e.agentId)} found ${e.refs.length} source(s)`;
      case 'subagent.started': return `${name(e.agentId)} delegated: ${e.task}`;
      case 'subagent.completed': return `Subagent ${e.childId.slice(0, 10)} ${e.status}: ${e.summary}`;
      case 'usage': return `${name(e.agentId)} used ${e.inputTokens}+${e.outputTokens} tokens on ${e.model}${e.estimated ? ' (estimated)' : ''}`;
      case 'step.completed': return `${name(e.agentId)} completed in ${(e.durationMs / 1000).toFixed(1)} s`;
      case 'step.failed': return `${name(e.agentId)} failed: ${e.error}`;
      case 'approval.required': return `Waiting for approval: ${e.message}`;
      case 'execution.completed': return `Séance ${e.status}`;
      case 'execution.failed': return `Séance failed: ${e.error}`;
      default: return e.type;
    }
  };
  if (!events.length) return <Empty title="No events yet" />;
  return (
    <ol className="min-h-0 flex-1 overflow-auto p-4 font-mono text-[11.5px]" aria-label="Execution timeline">
      {events.filter((e) => e.type !== 'step.delta').map((e, i) => (
        <li key={i} className={`flex gap-3 border-l hairline py-1 pl-3 ${e.type.includes('failed') ? 'text-bad' : e.type.startsWith('tool') ? 'text-muted' : 'text-moon'}`}>
          <span className="w-14 shrink-0 text-right text-muted">+{((e.ts - t0) / 1000).toFixed(2)}s</span>
          <span className="break-all">{describe(e)}</span>
        </li>
      ))}
    </ol>
  );
}
