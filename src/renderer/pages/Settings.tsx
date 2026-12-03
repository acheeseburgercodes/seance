import { useEffect, useState } from 'react';
import type { IpcOutputs } from '@shared/ipc';
import type { DisclosureRecord } from '@shared/types';
import { EssenceMeter } from '../components/EssenceMeter';
import { Badge, Button, Field, Input, Kbd, Panel, Select, Toggle } from '../components/ui';
import { LEVELS } from '../features/ask/AskPanel';
import { call, fmtAgo } from '../lib/api';
import { attempt, useApp } from '../stores/app';

const SECTIONS = ['Appearance', 'Accessibility', 'Audio', 'Orchestration', 'Budgets', 'Memory', 'Privacy', 'Indexing', 'Keyboard', 'Data', 'Diagnostics'] as const;

export default function Settings() {
  const { settings, updateSettings, workspace, agents, go, refreshAgents } = useApp();
  const [section, setSection] = useState<(typeof SECTIONS)[number]>('Appearance');
  const [info, setInfo] = useState<IpcOutputs['app.info'] | null>(null);
  const [disc, setDisc] = useState<DisclosureRecord[]>([]);
  const [excl, setExcl] = useState(workspace?.exclusions.join('\n') ?? '');
  useEffect(() => { void call('app.info').then(setInfo); }, []);
  useEffect(() => { if (section === 'Privacy') void call('privacy.disclosures', { workspaceId: null, limit: 200 }).then(setDisc); }, [section]);
  if (!settings) return null;
  const u = (p: Parameters<typeof updateSettings>[0]) => void attempt(() => updateSettings(p));

  return (
    <div className="flex h-full">
      <nav className="w-52 shrink-0 border-r hairline p-3">
        <h1 className="rite mb-3 px-2 text-sm text-violet-pale">Settings</h1>
        {SECTIONS.map((s) => <button key={s} onClick={() => setSection(s)} className={`block w-full rounded-md px-3 py-1.5 text-left text-[13px] ${section === s ? 'bg-violet-deep/20 text-moon' : 'text-muted hover:text-moon'}`}>{s}</button>)}
        <button onClick={() => go('gateway')} className="mt-2 block w-full rounded-md px-3 py-1.5 text-left text-[13px] text-muted hover:text-moon">Providers & runtimes →</button>
        <button onClick={() => go('coven')} className="block w-full rounded-md px-3 py-1.5 text-left text-[13px] text-muted hover:text-moon">Agents →</button>
      </nav>
      <div className="min-w-0 flex-1 overflow-auto p-6">
        <div className="mx-auto max-w-3xl space-y-4">
          {section === 'Appearance' && (
            <Panel title="Atmosphere" bodyClass="space-y-4 p-4">
              <Field label={`Animation intensity · ${Math.round(settings.animationIntensity * 100)}%`}><input type="range" min={0} max={1} step={0.05} value={settings.animationIntensity} onChange={(e) => u({ animationIntensity: Number(e.target.value) })} className="accent-[#8950E6]" /></Field>
              <div className="grid grid-cols-2 gap-3">
                <Toggle checked={settings.effects.fog} onChange={(v) => u({ effects: { fog: v } })} label="Spectral fog" />
                <Toggle checked={settings.effects.particles} onChange={(v) => u({ effects: { particles: v } })} label="Floating dust" />
                <Toggle checked={settings.effects.grain} onChange={(v) => u({ effects: { grain: v } })} label="Film grain" />
                <Toggle checked={settings.effects.glow} onChange={(v) => u({ effects: { glow: v } })} label="Glow" />
                <Toggle checked={settings.effects.cursorParticles} onChange={(v) => u({ effects: { cursorParticles: v } })} label="Cursor particles" />
                <Toggle checked={settings.lowPerformance} onChange={(v) => u({ lowPerformance: v })} label="Low-performance mode (conventional layout, no effects)" />
              </div>
              <Toggle checked={!settings.skipStartupCinematic} onChange={(v) => u({ skipStartupCinematic: !v, startupCinematicSeen: false })} label="Show the opening sequence on next launch" />
            </Panel>
          )}
          {section === 'Accessibility' && (
            <Panel title="Accessibility" bodyClass="space-y-3 p-4">
              <Toggle checked={settings.reducedMotion} onChange={(v) => u({ reducedMotion: v })} label="Reduced motion (also follows the OS setting)" />
              <p className="text-[12px] text-muted">The Ritual Chamber has a Timeline tab that lists every execution event as text. All controls are keyboard reachable; the command palette (Ctrl+K) reaches every screen.</p>
              <Field label="Default explanation level"><Select value={settings.defaultLevel} onChange={(e) => u({ defaultLevel: e.target.value as typeof settings.defaultLevel })}>{LEVELS.map((l) => <option key={l.id} value={l.id}>{l.label}</option>)}</Select></Field>
            </Panel>
          )}
          {section === 'Audio' && (
            <Panel title="Audio" bodyClass="space-y-3 p-4">
              <p className="text-[12px] text-muted">Audio is off by default. This build ships no audio assets, so these switches have nothing to play yet; they are kept so the preference persists once licensed sounds are added.</p>
              <Toggle checked={settings.audio.ambient} onChange={(v) => u({ audio: { ambient: v } })} label="Ambient sound" disabled />
              <Toggle checked={settings.audio.ui} onChange={(v) => u({ audio: { ui: v } })} label="Interface sounds" disabled />
            </Panel>
          )}
          {section === 'Orchestration' && (
            <Panel title="Orchestration limits" bodyClass="grid grid-cols-2 gap-3 p-4">
              <Field label="Default supervisor"><Select value={settings.defaultSupervisorId} onChange={(e) => u({ defaultSupervisorId: e.target.value })}>{agents.filter((a) => a.capabilities.includes('supervise')).map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</Select></Field>
              <Field label="Max parallel agents"><Input type="number" min={1} max={8} value={settings.orchestration.maxConcurrency} onChange={(e) => u({ orchestration: { maxConcurrency: Number(e.target.value) } })} /></Field>
              <Field label="Max plan steps"><Input type="number" min={1} max={24} value={settings.orchestration.maxSteps} onChange={(e) => u({ orchestration: { maxSteps: Number(e.target.value) } })} /></Field>
              <Field label="Max delegation depth" hint="Grand Séance planning is depth-bounded"><Input type="number" min={0} max={3} value={settings.orchestration.maxDelegationDepth} onChange={(e) => u({ orchestration: { maxDelegationDepth: Number(e.target.value) } })} /></Field>
              <Field label="Per-request token budget"><Input type="number" value={settings.orchestration.requestTokenBudget} onChange={(e) => u({ orchestration: { requestTokenBudget: Number(e.target.value) } })} /></Field>
              <Field label="Execution time limit (s)"><Input type="number" value={settings.orchestration.executionTimeoutMs / 1000} onChange={(e) => u({ orchestration: { executionTimeoutMs: Number(e.target.value) * 1000 } })} /></Field>
              <Button onClick={async () => { await attempt(() => call('agents.resetBuiltins'), 'Built-in agents restored (model assignments kept).'); await refreshAgents(); }}>Restore built-in agents</Button>
            </Panel>
          )}
          {section === 'Budgets' && (
            <>
              <Panel title="Global spending limits" bodyClass="grid grid-cols-3 gap-3 p-4">
                <Field label="Daily USD"><Input type="number" step={0.1} value={settings.budgets.dailyUsd ?? ''} onChange={(e) => u({ budgets: { dailyUsd: e.target.value === '' ? null : Number(e.target.value) } })} /></Field>
                <Field label="Monthly USD"><Input type="number" step={1} value={settings.budgets.monthlyUsd ?? ''} onChange={(e) => u({ budgets: { monthlyUsd: e.target.value === '' ? null : Number(e.target.value) } })} /></Field>
                <Field label="Daily paid tokens"><Input type="number" value={settings.budgets.dailyTokens ?? ''} onChange={(e) => u({ budgets: { dailyTokens: e.target.value === '' ? null : Number(e.target.value) } })} /></Field>
                <p className="col-span-3 text-[11.5px] text-muted">Checked before every paid call. Spend is computed from prices you enter per provider; providers without prices count tokens only. Local providers are never limited.</p>
              </Panel>
              <Panel title="Essence" bodyClass="p-4"><EssenceMeter /></Panel>
            </>
          )}
          {section === 'Memory' && (
            <Panel title="Memory" bodyClass="space-y-3 p-4 text-[12.5px]">
              <p>Each workspace has its own Grimoire. Nothing is shared across workspaces. Memory can be turned off per conversation from the conversation panel, and each memory can be marked shareable with external runtimes (off by default).</p>
              <Button disabled={!workspace} onClick={() => go('grimoire')}>Review what agents remember</Button>
            </Panel>
          )}
          {section === 'Privacy' && (
            <>
              <Panel title="Privacy" bodyClass="space-y-3 p-4">
                <div className="flex items-center gap-2 text-[12.5px]"><Badge tone="ok">telemetry off</Badge>SÉANCE has no telemetry. Nothing is sent anywhere except the model providers and runtimes you configure.</div>
                <p className="text-[11.5px] text-muted">Credentials, .env files, private keys and dependency folders are never indexed or sent. Known secret patterns are redacted from every outgoing request.</p>
              </Panel>
              <Panel title="Who received workspace information" bodyClass="p-0">
                <table className="w-full text-[12px]">
                  <thead className="text-left text-[10.5px] uppercase tracking-wider text-muted"><tr><th className="px-4 py-2">When</th><th>Recipient</th><th>Where</th><th>Purpose</th><th>Files</th><th>Size</th></tr></thead>
                  <tbody>{disc.map((d) => (
                    <tr key={d.id} className="border-t hairline align-top"><td className="whitespace-nowrap px-4 py-1.5 text-muted">{fmtAgo(d.ts)}</td><td>{d.recipientName}</td><td><Badge tone={d.local ? 'ok' : 'warn'}>{d.local ? 'this machine' : 'remote'}</Badge></td><td className="max-w-[220px] truncate" title={d.summary}>{d.summary}</td><td className="max-w-[200px] truncate font-mono text-[10.5px] text-muted" title={d.files.join('\n')}>{d.files.length ? d.files.join(', ') : '—'}</td><td className="whitespace-nowrap">{(d.bytes / 1024).toFixed(1)} KB</td></tr>
                  ))}</tbody>
                </table>
                {!disc.length && <p className="p-4 text-xs text-muted">No workspace content has been sent anywhere yet.</p>}
              </Panel>
            </>
          )}
          {section === 'Indexing' && (
            <Panel title="Indexing" bodyClass="space-y-3 p-4">
              <div className="grid grid-cols-2 gap-3">
                <Field label="Max file size (KB)"><Input type="number" value={settings.indexing.maxFileSizeKb} onChange={(e) => u({ indexing: { maxFileSizeKb: Number(e.target.value) } })} /></Field>
                <Field label="Max files per workspace"><Input type="number" value={settings.indexing.maxFiles} onChange={(e) => u({ indexing: { maxFiles: Number(e.target.value) } })} /></Field>
              </div>
              <Toggle checked={settings.indexing.embeddings} onChange={(v) => u({ indexing: { embeddings: v } })} label="Local semantic embeddings (needs an embedding model on a local provider)" />
              <Toggle checked={settings.indexing.ocr} onChange={() => undefined} disabled label="OCR for scanned PDFs and images (not included in this build)" />
              {workspace && (
                <Field label={`Exclusion rules for ${workspace.name}`} hint=".gitignore syntax, one per line. .gitignore files, dependency folders and secrets are always excluded.">
                  <textarea value={excl} onChange={(e) => setExcl(e.target.value)} rows={5} className="rounded-md bg-void p-2 font-mono text-[12px] shadow-rim" />
                  <Button size="sm" className="mt-1 self-start" onClick={() => void attempt(async () => { await call('ws.update', { id: workspace.id, exclusions: excl.split('\n').map((s) => s.trim()).filter(Boolean) }); await call('index.start', { workspaceId: workspace.id, full: true }); }, 'Saved. Reindexing.')}>Save and reindex</Button>
                </Field>
              )}
            </Panel>
          )}
          {section === 'Keyboard' && (
            <Panel title="Keyboard shortcuts" bodyClass="space-y-2 p-4 text-[13px]">
              {[['Command palette', 'Ctrl K'], ['Cancel current séance', 'Ctrl .'], ['Open Soul Map', 'Ctrl Shift M'], ['Send message', 'Enter'], ['New line', 'Shift Enter'], ['Close dialog', 'Esc']].map(([a, k]) => <div key={a} className="flex justify-between"><span>{a}</span><Kbd>{k}</Kbd></div>)}
            </Panel>
          )}
          {section === 'Data' && (
            <Panel title="Data" bodyClass="space-y-3 p-4 text-[12.5px]">
              <p>All data lives in one SQLite database in <span className="selectable font-mono text-[11.5px] text-violet-pale">{info?.userData}</span>. Exports never include API keys.</p>
              <Button disabled={!workspace} onClick={async () => { if (!workspace) return; const r = await call('mem.export', { workspaceId: workspace.id }); if (r.path) useApp.getState().toast(`Exported to ${r.path}`, 'success'); }}>Export current workspace knowledge</Button>
              <Button onClick={async () => { const r = await call('agents.export', { ids: agents.map((a) => a.id) }); if (r.path) useApp.getState().toast(`Agents exported to ${r.path}`, 'success'); }}>Export agents (no credentials)</Button>
            </Panel>
          )}
          {section === 'Diagnostics' && (
            <Panel title="Diagnostics" bodyClass="space-y-1 p-4 font-mono text-[12px]">
              <div>SÉANCE {info?.version}</div><div>Electron {info?.electron} · {info?.platform}</div><div>Data: {info?.userData}</div><div>Demo workspaces: {info?.demoDataPath ?? 'not bundled'}</div>
            </Panel>
          )}
        </div>
      </div>
    </div>
  );
}
