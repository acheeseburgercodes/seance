import { Activity, Cpu, KeyRound, Plus, Server, Trash2, Zap } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { ModelInfo, ProviderConfig, ProviderHealth, ProviderType, RuntimeConfig, RuntimeHealth, UsageSummary } from '@shared/types';
import type { IpcOutputs } from '@shared/ipc';
import { EssenceMeter } from '../components/EssenceMeter';
import { Badge, Button, Field, Input, Modal, Panel, Select, Tabs, Toggle } from '../components/ui';
import { Onboarding } from '../features/providers/Onboarding';
import { PRESETS, providerDraft } from '../features/providers/presets';
import { call, fmtTokens, fmtUsd } from '../lib/api';
import { attempt, useApp } from '../stores/app';

type Draft = ReturnType<typeof providerDraft> & { id?: string; apiKey?: string };

export default function Gateway() {
  const [tab, setTab] = useState<'providers' | 'local' | 'hermes' | 'external' | 'usage'>('providers');
  return (
    <div className="flex h-full flex-col">
      <div className="flex h-12 shrink-0 items-center gap-4 border-b hairline px-5">
        <h1 className="rite text-sm text-violet-pale glow-text">The Gateway</h1>
        <Tabs value={tab} onChange={setTab} items={[{ id: 'providers', label: 'Model providers' }, { id: 'local', label: 'Local inference' }, { id: 'hermes', label: 'Hermes' }, { id: 'external', label: 'External agents' }, { id: 'usage', label: 'Usage' }]} />
      </div>
      <div className="min-h-0 flex-1 overflow-auto p-5">
        {tab === 'providers' && <Providers />}
        {tab === 'local' && <div className="mx-auto max-w-3xl"><Onboarding onClose={() => setTab('providers')} /></div>}
        {tab === 'hermes' && <Runtimes type="hermes" />}
        {tab === 'external' && <Runtimes type="external" />}
        {tab === 'usage' && <Usage />}
      </div>
    </div>
  );
}

function Providers() {
  const { providers, refreshProviders } = useApp();
  const [draft, setDraft] = useState<Draft | null>(null);
  const [health, setHealth] = useState<Record<string, ProviderHealth>>({});
  const runTest = async (id: string) => {
    setHealth((h) => ({ ...h, [id]: { providerId: id, ok: false, status: 'error', latencyMs: null, models: [], checkedAt: Date.now(), message: 'Testing…' } }));
    const r = await call('providers.test', { id }).catch((e: Error) => ({ providerId: id, ok: false, status: 'error' as const, latencyMs: null, models: [], checkedAt: Date.now(), message: e.message }));
    setHealth((h) => ({ ...h, [id]: r }));
  };
  useEffect(() => { for (const p of providers) void runTest(p.id); }, [providers.length]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="grid grid-cols-[1fr_380px] gap-5">
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <p className="text-[12.5px] text-muted">Configure as many providers as you like and give each entity its own. Consumer chat subscriptions (ChatGPT Plus, Claude Pro, Gemini Advanced) do not include API access; API keys come from each provider's developer console.</p>
          <AddProvider onPick={(t) => setDraft(providerDraft(t))} />
        </div>
        {providers.map((p) => {
          const h = health[p.id];
          return (
            <div key={p.id} className="panel flex items-center gap-4 p-4">
              <div className={`flex h-10 w-10 items-center justify-center rounded-lg shadow-rim ${PRESETS[p.type].local ? 'bg-[#0f231c] text-ok' : 'bg-violet-deep/20 text-violet-pale'}`}>{PRESETS[p.type].local ? <Cpu size={17} /> : <Zap size={17} />}</div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2"><span className="text-[14px] font-medium">{p.name}</span><Badge>{PRESETS[p.type].label}</Badge>{p.paid ? <Badge tone="warn">paid</Badge> : <Badge tone="ok">free / local</Badge>}{!p.enabled && <Badge>disabled</Badge>}{p.hasCredential && <Badge tone="violet"><KeyRound size={10} /> key stored</Badge>}</div>
                <div className="mt-0.5 truncate font-mono text-[11px] text-muted">{p.baseUrl} · {p.defaultModel || 'no model'} · ctx {fmtTokens(p.contextWindow)} · {p.maxConcurrency} concurrent</div>
                {h && <div className={`mt-1 text-[11.5px] ${h.ok ? 'text-ok' : 'text-bad'}`}>{h.message}</div>}
              </div>
              <Button size="sm" onClick={() => void runTest(p.id)}><Activity size={12} /> Test</Button>
              <Button size="sm" onClick={() => setDraft({ ...providerDraft(p.type), ...p })}>Edit</Button>
              <Button size="sm" variant="quiet" aria-label="Delete" onClick={async () => { if (confirm(`Remove ${p.name}? Its stored key is deleted and agents using it lose their model.`)) { await call('providers.delete', { id: p.id }); await refreshProviders(); } }}><Trash2 size={13} /></Button>
            </div>
          );
        })}
        {!providers.length && <div className="panel p-6 text-center text-[13px] text-muted">No providers yet. Start with a local server in “Local inference”, or add a cloud provider.</div>}
      </div>
      <div className="space-y-4">
        <Panel title="The Essence Meter" bodyClass="p-4"><EssenceMeter /></Panel>
        <Panel title="Credentials" bodyClass="p-4 text-[12px] leading-relaxed text-muted">API keys are encrypted with the operating system's credential protection (Windows DPAPI via Electron safeStorage) and stored only as ciphertext. They never reach this window: the interface only knows whether a key exists. Keys are never written to logs, exports or the repository.</Panel>
      </div>
      <ProviderEditor draft={draft} onClose={() => setDraft(null)} onSaved={async () => { setDraft(null); await refreshProviders(); }} />
    </div>
  );
}

function AddProvider({ onPick }: { onPick: (t: ProviderType) => void }) {
  return (
    <Select aria-label="Add provider" value="" onChange={(e) => e.target.value && onPick(e.target.value as ProviderType)} className="!w-52 shrink-0">
      <option value="">+ Add provider…</option>
      <optgroup label="Local">{(Object.keys(PRESETS) as ProviderType[]).filter((t) => PRESETS[t].local).map((t) => <option key={t} value={t}>{PRESETS[t].label}</option>)}</optgroup>
      <optgroup label="Cloud / custom">{(Object.keys(PRESETS) as ProviderType[]).filter((t) => !PRESETS[t].local).map((t) => <option key={t} value={t}>{PRESETS[t].label}</option>)}</optgroup>
    </Select>
  );
}

function ProviderEditor({ draft, onClose, onSaved }: { draft: Draft | null; onClose: () => void; onSaved: () => Promise<void> }) {
  const { providers } = useApp();
  const [d, setD] = useState<Draft | null>(draft);
  const [models, setModels] = useState<ModelInfo[]>([]);
  useEffect(() => { setD(draft ? { ...draft, apiKey: undefined } : null); setModels([]); }, [draft]);
  if (!d) return null;
  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setD({ ...d, [k]: v });
  const preset = PRESETS[d.type];
  const existing = d.id ? providers.find((p) => p.id === d.id) : undefined;
  const save = async () => {
    const { id, apiKey, ...rest } = d as Draft & Partial<ProviderConfig>;
    const clean = { ...rest } as Record<string, unknown>;
    delete clean.hasCredential; delete clean.createdAt;
    const saved = await attempt(() => call('providers.save', { ...(clean as ReturnType<typeof providerDraft>), id, apiKey: apiKey === undefined ? undefined : apiKey }), 'Provider saved.');
    if (saved) { await onSaved(); return saved; }
    return null;
  };
  return (
    <Modal open onClose={onClose} title={`${existing ? 'Edit' : 'Add'} ${preset.label}`} width={720}>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Display name"><Input value={d.name} onChange={(e) => set('name', e.target.value)} /></Field>
        <Field label="Base URL" hint={preset.local ? 'Self-hosted servers on another machine work too' : undefined}><Input value={d.baseUrl} onChange={(e) => set('baseUrl', e.target.value)} className="font-mono" /></Field>
        {(preset.needsKey || d.type === 'openai-compatible' || d.type === 'vllm' || d.type === 'localai') && (
          <Field label="API key" hint={existing?.hasCredential ? 'A key is stored. Leave empty to keep it; type a new one to replace.' : preset.needsKey ? 'Required' : 'Optional for self-hosted servers'}>
            <Input type="password" autoComplete="off" placeholder={existing?.hasCredential ? '•••••••• (stored)' : preset.keyHint ?? ''} value={d.apiKey ?? ''} onChange={(e) => set('apiKey', e.target.value)} />
          </Field>
        )}
        <Field label="Default model">
          <div className="flex gap-1.5">
            <Input value={d.defaultModel} onChange={(e) => set('defaultModel', e.target.value)} list="models" className="font-mono" />
            <datalist id="models">{models.map((m) => <option key={m.id} value={m.id} />)}</datalist>
            <Button size="sm" disabled={!existing} title={existing ? 'Discover models from the server' : 'Save first, then discover'} onClick={async () => existing && setModels((await attempt(() => call('providers.models', { id: existing.id }))) ?? [])}>Discover</Button>
          </div>
        </Field>
        <Field label="Embedding model" hint="Local semantic search (e.g. nomic-embed-text)"><Input value={d.embeddingModel ?? ''} onChange={(e) => set('embeddingModel', e.target.value || null)} className="font-mono" /></Field>
        <Field label="Context window (tokens)"><Input type="number" value={d.contextWindow} onChange={(e) => set('contextWindow', Number(e.target.value))} /></Field>
        <Field label="Max output tokens"><Input type="number" value={d.maxOutputTokens} onChange={(e) => set('maxOutputTokens', Number(e.target.value))} /></Field>
        <Field label="Temperature"><Input type="number" step={0.1} value={d.temperature} onChange={(e) => set('temperature', Number(e.target.value))} /></Field>
        <Field label="Timeout (s)"><Input type="number" value={d.timeoutMs / 1000} onChange={(e) => set('timeoutMs', Number(e.target.value) * 1000)} /></Field>
        <Field label="Max concurrent requests"><Input type="number" min={1} value={d.maxConcurrency} onChange={(e) => set('maxConcurrency', Number(e.target.value))} /></Field>
        <Field label="Requests per minute" hint="Empty = no limit"><Input type="number" value={d.requestsPerMinute ?? ''} onChange={(e) => set('requestsPerMinute', e.target.value ? Number(e.target.value) : null)} /></Field>
        <Field label="Retries / base delay (ms)"><div className="flex gap-1.5"><Input type="number" min={0} max={5} value={d.retry.maxRetries} onChange={(e) => set('retry', { ...d.retry, maxRetries: Number(e.target.value) })} /><Input type="number" value={d.retry.baseDelayMs} onChange={(e) => set('retry', { ...d.retry, baseDelayMs: Number(e.target.value) })} /></div></Field>
        <Field label="Fallback provider" hint="Never automatic to a paid provider outside Netherworld">
          <Select value={d.fallbackProviderId ?? ''} onChange={(e) => set('fallbackProviderId', e.target.value || null)}><option value="">None</option>{providers.filter((p) => p.id !== d.id).map((p) => <option key={p.id} value={p.id}>{p.name}{p.paid ? ' (paid)' : ''}</option>)}</Select>
        </Field>
        <Field label="Price per 1M tokens (input / output USD)" hint="For cost estimates only; leave empty if unknown">
          <div className="flex gap-1.5">
            <Input type="number" step={0.01} value={d.pricing?.inputPerM ?? ''} onChange={(e) => set('pricing', e.target.value === '' ? null : { inputPerM: Number(e.target.value), outputPerM: d.pricing?.outputPerM ?? 0 })} />
            <Input type="number" step={0.01} value={d.pricing?.outputPerM ?? ''} onChange={(e) => set('pricing', { inputPerM: d.pricing?.inputPerM ?? 0, outputPerM: Number(e.target.value) })} />
          </div>
        </Field>
        <Field label="Provider budget (daily USD / monthly USD / daily tokens)">
          <div className="flex gap-1.5">
            <Input type="number" step={0.01} value={d.budget.dailyUsd ?? ''} onChange={(e) => set('budget', { ...d.budget, dailyUsd: e.target.value === '' ? null : Number(e.target.value) })} />
            <Input type="number" step={0.01} value={d.budget.monthlyUsd ?? ''} onChange={(e) => set('budget', { ...d.budget, monthlyUsd: e.target.value === '' ? null : Number(e.target.value) })} />
            <Input type="number" value={d.budget.dailyTokens ?? ''} onChange={(e) => set('budget', { ...d.budget, dailyTokens: e.target.value === '' ? null : Number(e.target.value) })} />
          </div>
        </Field>
        <div className="col-span-2 flex flex-wrap gap-4 rounded-lg bg-void p-3 shadow-rim">
          {(['streaming', 'toolCalling', 'structuredOutput', 'multimodal', 'embeddings'] as const).map((k) => <Toggle key={k} checked={d.capabilities[k]} onChange={(v) => set('capabilities', { ...d.capabilities, [k]: v })} label={<span className="text-[12px]">{k}</span>} />)}
          <Toggle checked={d.paid} onChange={(v) => set('paid', v)} label={<span className="text-[12px]">May cost money</span>} />
          <Toggle checked={d.enabled} onChange={(v) => set('enabled', v)} label={<span className="text-[12px]">Enabled</span>} />
        </div>
      </div>
      <div className="mt-4 flex justify-end gap-2"><Button onClick={onClose}>Cancel</Button><Button variant="primary" onClick={() => void save()}>Save</Button></div>
    </Modal>
  );
}

function Runtimes({ type }: { type: 'hermes' | 'external' }) {
  const { runtimes, refreshProviders, settings, updateSettings } = useApp();
  const [form, setForm] = useState<{ id?: string; name: string; baseUrl: string; profile: string; apiKey: string; timeoutMs: number } | null>(null);
  const [health, setHealth] = useState<Record<string, RuntimeHealth>>({});
  const [tool, setTool] = useState<IpcOutputs['runtimes.toolServerInfo'] | null>(null);
  const list = runtimes.filter((r) => r.type === type);
  useEffect(() => { for (const r of list) void call('runtimes.test', { id: r.id }).then((h) => setHealth((s) => ({ ...s, [r.id]: h }))); }, [list.length]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (type === 'hermes') void call('runtimes.toolServerInfo').then(setTool); }, [type, settings?.hermesToolServer.enabled]);
  const edit = (r?: RuntimeConfig) => setForm(r ? { id: r.id, name: r.name, baseUrl: r.baseUrl, profile: r.profile ?? '', apiKey: '', timeoutMs: r.timeoutMs } : { name: type === 'hermes' ? 'Local Hermes' : 'My agent', baseUrl: type === 'hermes' ? 'http://127.0.0.1:8642' : 'http://127.0.0.1:9000', profile: '', apiKey: '', timeoutMs: 900_000 });

  return (
    <div className="grid grid-cols-[1fr_420px] gap-5">
      <div className="space-y-3">
        {type === 'hermes' ? (
          <div className="panel p-4 text-[12.5px] leading-relaxed text-[#c4c4cc]">
            <p><b className="text-violet-pale">Hermes Agent</b> (Nous Research) connects through its documented API server. In <span className="font-mono">~/.hermes/.env</span> set <span className="font-mono">API_SERVER_ENABLED=true</span> and <span className="font-mono">API_SERVER_KEY=…</span>, then run <span className="font-mono">hermes gateway</span>. It listens on <span className="font-mono">http://127.0.0.1:8642</span> by default.</p>
            <p className="mt-2 text-muted">SÉANCE uses /v1/runs with streamed run events, so tool calls and subagent delegations appear live in the Ritual Chamber; cancellation calls /v1/runs/&#123;id&#125;/stop. Hermes chooses its own model in its config. Its autonomous loop expects tool calling and large context windows (its local-model guide targets 64K+), so very small local models may not cope. In that case use native orchestration.</p>
            <p className="mt-2 text-warn">Hermes's own built-in tools (terminal, files, browser) are governed by Hermes's configuration and approval system, not by SÉANCE. Restrict its toolsets in Hermes, or run it with its Docker backend, before pointing it at sensitive work.</p>
          </div>
        ) : (
          <div className="panel p-4 text-[12.5px] leading-relaxed text-[#c4c4cc]">External agents must implement the <span className="font-mono">seance-agent/1</span> protocol (GET /health, POST /execute with SSE events, POST /cancel). See docs/external-agent-protocol.md. A plain OpenAI-compatible model server is not an agent: add it as a model provider instead.</div>
        )}
        <div className="flex justify-end"><Button variant="primary" onClick={() => edit()}><Plus size={13} /> Add {type === 'hermes' ? 'Hermes instance' : 'external agent'}</Button></div>
        {list.map((r) => {
          const h = health[r.id];
          return (
            <div key={r.id} className="panel flex items-center gap-4 p-4">
              <Server size={18} className="text-violet-spectral" />
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2"><span className="text-[14px] font-medium">{r.name}</span>{h && <Badge tone={h.ok ? 'ok' : 'bad'}>{h.status}</Badge>}{h?.version && <Badge>{h.version}</Badge>}</div>
                <div className="font-mono text-[11px] text-muted">{r.baseUrl}{r.profile ? ` · profile ${r.profile}` : ''}</div>
                {h && <div className={`mt-1 text-[11.5px] ${h.ok ? 'text-ok' : 'text-bad'}`}>{h.message}</div>}
                {h?.ok && <div className="mt-1 flex flex-wrap gap-1">{Object.entries(h.capabilities).filter(([, v]) => v).map(([k]) => <Badge key={k} tone="violet">{k}</Badge>)}</div>}
              </div>
              <Button size="sm" onClick={async () => { const t = await call('runtimes.test', { id: r.id }); setHealth((s) => ({ ...s, [r.id]: t })); }}><Activity size={12} /> Test</Button>
              <Button size="sm" onClick={() => edit(r)}>Edit</Button>
              <Button size="sm" variant="quiet" onClick={async () => { if (confirm(`Remove ${r.name}?`)) { await call('runtimes.delete', { id: r.id }); await refreshProviders(); } }}><Trash2 size={13} /></Button>
            </div>
          );
        })}
      </div>
      {type === 'hermes' && (
        <Panel title="SÉANCE tools for Hermes (MCP)" bodyClass="space-y-3 p-4 text-[12.5px]">
          <Toggle checked={!!settings?.hermesToolServer.enabled} onChange={(v) => void attempt(() => updateSettings({ hermesToolServer: { enabled: v } }))} label="Serve read-only project tools on 127.0.0.1" />
          <p className="text-[11.5px] text-muted">Hermes can then call search_project, read_file_range, find_symbol and the other tools allowed on the Hermes entity. Access requires a token, is limited to localhost, and only reaches the workspace of the task SÉANCE gave it.</p>
          {tool?.running && tool.hermesConfigSnippet && (
            <>
              <div className="text-[11px] text-muted">Add to Hermes, then run <span className="font-mono">/reload mcp</span> or restart its gateway:</div>
              <pre className="selectable overflow-auto rounded-md bg-void p-3 font-mono text-[11px] text-violet-pale shadow-rim">{tool.hermesConfigSnippet}</pre>
              <Button size="sm" onClick={() => void navigator.clipboard.writeText(tool.hermesConfigSnippet!)}>Copy snippet (includes token)</Button>
              <div className="flex flex-wrap gap-1">{tool.tools.map((t) => <Badge key={t}>{t}</Badge>)}</div>
            </>
          )}
        </Panel>
      )}
      <Modal open={!!form} onClose={() => setForm(null)} title={form?.id ? 'Edit runtime' : 'Add runtime'}>
        {form && (
          <div className="space-y-3">
            <Field label="Name"><Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
            <Field label="Base URL" hint={type === 'hermes' ? 'Local or remote Hermes API server' : 'seance-agent/1 endpoint'}><Input value={form.baseUrl} onChange={(e) => setForm({ ...form, baseUrl: e.target.value })} className="font-mono" /></Field>
            <Field label={type === 'hermes' ? 'API_SERVER_KEY' : 'Bearer token'} hint="Stored encrypted; leave empty to keep the current one"><Input type="password" value={form.apiKey} onChange={(e) => setForm({ ...form, apiKey: e.target.value })} /></Field>
            {type === 'hermes' && <Field label="Profile (model id)" hint="Optional: the profile name shown by /v1/models"><Input value={form.profile} onChange={(e) => setForm({ ...form, profile: e.target.value })} /></Field>}
            <Field label="Timeout (minutes)"><Input type="number" value={form.timeoutMs / 60000} onChange={(e) => setForm({ ...form, timeoutMs: Number(e.target.value) * 60000 })} /></Field>
            <div className="flex justify-end gap-2"><Button onClick={() => setForm(null)}>Cancel</Button><Button variant="primary" onClick={async () => { const r = await attempt(() => call('runtimes.save', { id: form.id, type, name: form.name, baseUrl: form.baseUrl, profile: form.profile || null, enabled: true, timeoutMs: form.timeoutMs, apiKey: form.apiKey || undefined }), 'Runtime saved.'); if (r) { setForm(null); await refreshProviders(); setHealth({ ...health, [r.id]: await call('runtimes.test', { id: r.id }) }); } }}>Save and test</Button></div>
          </div>
        )}
      </Modal>
    </div>
  );
}

function Usage() {
  const [u, setU] = useState<UsageSummary | null>(null);
  const agents = useApp((s) => s.agents);
  useEffect(() => { void call('usage.summary').then(setU); }, []);
  if (!u) return null;
  return (
    <div className="mx-auto max-w-4xl space-y-5">
      <EssenceMeter />
      <Panel title="By provider (this month)" bodyClass="p-0">
        <table className="w-full text-[12.5px]">
          <thead className="text-left text-[10.5px] uppercase tracking-wider text-muted"><tr><th className="px-4 py-2">Provider</th><th>Requests</th><th>Input</th><th>Output</th><th>Failures</th><th>Avg latency</th><th>Cost</th></tr></thead>
          <tbody>{u.byProvider.map((p) => <tr key={p.providerId} className="border-t hairline"><td className="px-4 py-2">{p.name}</td><td>{p.requests}</td><td>{fmtTokens(p.inputTokens)}</td><td>{fmtTokens(p.outputTokens)}</td><td className={p.failures ? 'text-bad' : ''}>{p.failures}</td><td>{p.avgLatencyMs} ms</td><td>{fmtUsd(p.costUsd)}</td></tr>)}</tbody>
        </table>
        {!u.byProvider.length && <p className="p-4 text-xs text-muted">No model calls this month.</p>}
      </Panel>
      <Panel title="By entity (this month)" bodyClass="p-4">
        <div className="grid grid-cols-3 gap-2">{u.byAgent.map((a) => <div key={a.agentId} className="rounded-md bg-void p-2 shadow-rim text-[12px]"><div>{agents.find((x) => x.id === a.agentId)?.name ?? a.agentId}</div><div className="font-mono text-[11px] text-muted">{a.requests} calls · {fmtTokens(a.tokens)} tokens</div></div>)}</div>
      </Panel>
    </div>
  );
}
