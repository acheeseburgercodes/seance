import { motion } from 'motion/react';
import { Copy, Download, MessageCircle, Plus, Settings2, Upload } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { RuntimeHealth, UsageSummary } from '@shared/types';
import { AgentSigil } from '../components/Sigil';
import { Badge, Button, Toggle } from '../components/ui';
import { call, fmtTokens } from '../lib/api';
import { attempt, useApp } from '../stores/app';

export default function Coven() {
  const { agents, providers, runtimes, refreshAgents, editAgent, go, workspace, toast } = useApp();
  const [usage, setUsage] = useState<UsageSummary | null>(null);
  const [health, setHealth] = useState<Record<string, RuntimeHealth>>({});
  useEffect(() => {
    void call('usage.summary').then(setUsage);
    for (const r of runtimes.filter((x) => x.type !== 'native')) void call('runtimes.test', { id: r.id }).then((h) => setHealth((s) => ({ ...s, [r.id]: h })));
  }, [runtimes]);

  const status = (a: (typeof agents)[number]): { tone: 'ok' | 'warn' | 'bad' | 'muted'; text: string } => {
    if (!a.enabled) return { tone: 'muted', text: 'disabled' };
    if (a.deterministic) return { tone: 'ok', text: 'deterministic · offline' };
    if (a.runtimeId !== 'native') { const h = health[a.runtimeId]; return h ? { tone: h.ok ? 'ok' : 'bad', text: h.ok ? 'runtime connected' : h.status } : { tone: 'muted', text: 'checking…' }; }
    if (!a.providerId) return { tone: 'warn', text: 'no model assigned' };
    const p = providers.find((x) => x.id === a.providerId);
    return p ? { tone: p.enabled ? 'ok' : 'warn', text: p.enabled ? 'ready' : 'provider disabled' } : { tone: 'bad', text: 'provider missing' };
  };

  return (
    <div className="h-full overflow-auto p-6">
      <div className="mb-5 flex items-end justify-between">
        <div>
          <h1 className="rite text-xl text-moon glow-text">The Coven</h1>
          <p className="script mt-1 text-[16px] italic text-muted">Entities are chosen by their registered capabilities, never by their names.</p>
        </div>
        <div className="flex gap-2">
          <Button onClick={async () => { const r = await call('agents.import'); if (r.imported) { await refreshAgents(); toast(`Imported ${r.imported} agent(s).`, 'success'); } if (r.errors.length) toast(r.errors.join('; '), 'error'); }}><Upload size={13} /> Import</Button>
          <Button onClick={async () => { const r = await call('agents.export', { ids: agents.filter((a) => !a.builtin).map((a) => a.id).concat(agents.filter((a) => a.builtin).map((a) => a.id)) }); if (r.path) toast(`Exported without credentials to ${r.path}`, 'success'); }}><Download size={13} /> Export</Button>
          <Button variant="primary" onClick={() => editAgent(null)}><Plus size={13} /> Summon a new entity</Button>
        </div>
      </div>
      <div className="grid grid-cols-[repeat(auto-fill,minmax(300px,1fr))] gap-3">
        {agents.map((a, i) => {
          const st = status(a);
          const u = usage?.byAgent.find((x) => x.agentId === a.id);
          const p = providers.find((x) => x.id === a.providerId);
          const rt = runtimes.find((x) => x.id === a.runtimeId);
          return (
            <motion.article key={a.id} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.03 }} className={`panel flex flex-col p-4 ${a.enabled ? '' : 'opacity-60'}`}>
              <div className="flex items-start gap-3">
                <AgentSigil avatar={a.avatar} accent={a.accent} state={a.enabled ? 'queued' : 'dormant'} size={52} />
                <div className="min-w-0 flex-1">
                  <h2 className="script text-[20px] leading-tight" style={{ color: a.accent }}>{a.name}</h2>
                  <div className="text-[11px] uppercase tracking-wider text-muted">{a.title}</div>
                </div>
                <Toggle checked={a.enabled} onChange={(v) => void attempt(async () => { await call('agents.save', { ...a, enabled: v }); await refreshAgents(); })} />
              </div>
              <p className="mt-3 flex-1 text-[12.5px] leading-relaxed text-[#c9bdd8]">{a.description}</p>
              <div className="mt-3 flex flex-wrap gap-1">{a.capabilities.map((c) => <Badge key={c} tone="violet">{c}</Badge>)}</div>
              <dl className="mt-3 grid grid-cols-[80px_1fr] gap-y-0.5 text-[11.5px]">
                <dt className="text-muted">Runtime</dt><dd className="truncate">{rt?.name ?? a.runtimeId}</dd>
                <dt className="text-muted">Model</dt><dd className="truncate font-mono text-[11px]">{a.deterministic ? '— none needed' : a.runtimeId !== 'native' ? 'configured in runtime' : p ? `${p.name} · ${a.modelId || p.defaultModel}` : '—'}</dd>
                <dt className="text-muted">Tools</dt><dd className="truncate text-muted">{a.allowedTools.length ? a.allowedTools.join(', ') : 'none'}</dd>
                <dt className="text-muted">Memory</dt><dd>{a.memoryPolicy.read ? 'read' : 'no read'}{a.memoryPolicy.write ? ' · write' : ''}</dd>
                <dt className="text-muted">Activity</dt><dd>{u ? `${u.requests} calls · ${fmtTokens(u.tokens)} tokens this month` : 'no model calls yet'}</dd>
              </dl>
              <div className="mt-3 flex items-center gap-1.5 border-t hairline pt-3">
                <Badge tone={st.tone}>{st.text}</Badge>
                <div className="flex-1" />
                <Button size="sm" variant="quiet" title="Talk directly" disabled={!workspace || !a.enabled} onClick={() => { go('crypt'); setTimeout(() => window.dispatchEvent(new CustomEvent('seance:summon', { detail: a.id })), 300); }}><MessageCircle size={13} /></Button>
                <Button size="sm" variant="quiet" title="Duplicate" onClick={() => void attempt(async () => { const c = await call('agents.duplicate', { id: a.id }); await refreshAgents(); editAgent(c.id); })}><Copy size={13} /></Button>
                <Button size="sm" title="Configure" onClick={() => editAgent(a.id)}><Settings2 size={13} /> Configure</Button>
              </div>
            </motion.article>
          );
        })}
      </div>
    </div>
  );
}
