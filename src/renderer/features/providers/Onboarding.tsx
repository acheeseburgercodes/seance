import { Check, Download, HardDrive, RefreshCw, X } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import type { ModelInfo, ModelRecommendation, OllamaStatus, PullProgress } from '@shared/types';
import { Badge, Button, Progress } from '../../components/ui';
import { call, on } from '../../lib/api';
import { attempt, useApp } from '../../stores/app';
import { providerDraft } from './presets';

type Detected = Array<{ type: string; baseUrl: string; running: boolean; models: ModelInfo[] }>;

/** First-run wizard: detect local servers and hardware, recommend models, connect one. Nothing downloads without confirmation. */
export function Onboarding({ onClose }: { onClose: () => void }) {
  const { refreshProviders, updateSettings, toast } = useApp();
  const [ollama, setOllama] = useState<OllamaStatus | null>(null);
  const [detected, setDetected] = useState<Detected>([]);
  const [recs, setRecs] = useState<{ hardware: { totalRamGb: number; gpus: Array<{ name: string; vramGb: number | null }>; cpuModel: string }; recommendations: ModelRecommendation[] } | null>(null);
  const [pulls, setPulls] = useState<Record<string, PullProgress>>({});
  const [confirm, setConfirm] = useState<ModelRecommendation | null>(null);
  const [busy, setBusy] = useState(false);

  const scan = useCallback(async () => {
    setBusy(true);
    const [o, d, r] = await Promise.all([call('ollama.status'), call('providers.detectLocal'), call('ollama.recommendations')]);
    setOllama(o); setDetected(d); setRecs(r); setBusy(false);
  }, []);

  useEffect(() => {
    void scan();
    return on('ollama.pull', (p) => {
      setPulls((s) => ({ ...s, [p.model]: p }));
      if (p.done && !p.error && p.status === 'success') { toast(`${p.model} is ready.`, 'success'); void scan(); }
      if (p.error) toast(`Download of ${p.model} failed: ${p.error}`, 'error');
    });
  }, [scan, toast]);

  const connect = async (type: 'ollama' | 'lmstudio' | 'llamacpp' | 'vllm' | 'localai', baseUrl: string, model: string, embedding: string | null) => {
    const p = await attempt(() => call('providers.save', { ...providerDraft(type, { baseUrl, defaultModel: model, embeddingModel: embedding, contextWindow: 8192 }) }));
    if (!p) return;
    const h = await call('providers.test', { id: p.id });
    await refreshProviders();
    await updateSettings({ onboardingComplete: true });
    toast(h.ok ? `Connected ${p.name} (${model}). The Coven can now speak.` : `Saved ${p.name}, but the test failed: ${h.message}`, h.ok ? 'success' : 'error');
    onClose();
  };

  const installed = ollama?.models ?? [];
  const chatModels = installed.filter((m) => !/embed/i.test(m.id));
  const embedModel = installed.find((m) => /embed/i.test(m.id))?.id ?? null;
  const others = detected.filter((d) => d.type !== 'ollama' && d.running);
  const vram = recs ? Math.max(0, ...recs.hardware.gpus.map((g) => g.vramGb ?? 0)) : 0;

  return (
    <div className="space-y-5">
      <p className="script text-[17px] leading-snug text-violet-pale/90">SÉANCE works without paid API keys. Connect a local model and every entity runs on your own machine.</p>

      <section className="rounded-lg bg-void p-3.5 shadow-rim">
        <div className="flex items-center justify-between">
          <h4 className="flex items-center gap-2 text-[13px] font-medium"><HardDrive size={14} className="text-violet-spectral" /> This machine</h4>
          <Button size="sm" variant="quiet" onClick={() => void scan()} disabled={busy}><RefreshCw size={12} className={busy ? 'animate-spin' : ''} /> Rescan</Button>
        </div>
        {recs && <p className="mt-1 text-xs text-muted">{recs.hardware.totalRamGb.toFixed(0)} GB RAM · {recs.hardware.gpus.map((g) => `${g.name}${g.vramGb ? ` (${g.vramGb.toFixed(1)} GB)` : ''}`).join(', ') || 'no GPU detected'} · {recs.hardware.cpuModel}</p>}
        {vram > 0 && vram <= 4.1 && <p className="mt-1 text-[11px] text-muted">GPU memory is reported by Windows and may be capped at 4 GB for some cards. Treat it as approximate.</p>}
      </section>

      <section className="rounded-lg bg-void p-3.5 shadow-rim">
        <div className="flex items-center justify-between">
          <h4 className="text-[13px] font-medium">Ollama</h4>
          {ollama && <Badge tone={ollama.running ? 'ok' : ollama.installed ? 'warn' : 'muted'}>{ollama.running ? `running · v${ollama.version}` : ollama.installed ? 'installed, not running' : 'not found'}</Badge>}
        </div>
        <p className="mt-1 text-xs text-muted">{ollama?.message ?? 'Checking…'}</p>
        {ollama && !ollama.running && (
          <ul className="mt-2 list-inside list-disc space-y-0.5 text-[11.5px] text-muted">
            {!ollama.installed && <li>Install Ollama from <span className="font-mono text-violet-pale">ollama.com/download</span> (SÉANCE never installs software for you).</li>}
            <li>Start the Ollama app from the Start menu, or run <span className="font-mono text-violet-pale">ollama serve</span>.</li>
            <li>If you changed its port, add it manually in the Gateway with your base URL.</li>
          </ul>
        )}
        {chatModels.length > 0 && (
          <div className="mt-3 space-y-1.5">
            <div className="text-[11px] uppercase tracking-wider text-muted">Installed models</div>
            {chatModels.map((m) => (
              <div key={m.id} className="flex items-center justify-between rounded-md bg-surface px-3 py-2 shadow-rim">
                <div><span className="font-mono text-[12.5px]">{m.id}</span> <span className="text-[11px] text-muted">{m.parameterSize} {m.quantization} {m.sizeBytes ? `· ${(m.sizeBytes / 1e9).toFixed(1)} GB` : ''}</span></div>
                <Button size="sm" variant="primary" onClick={() => void connect('ollama', ollama!.baseUrl, m.id, embedModel)}><Check size={12} /> Use this</Button>
              </div>
            ))}
          </div>
        )}
        {ollama?.running && recs && (
          <div className="mt-3 space-y-1.5">
            <div className="text-[11px] uppercase tracking-wider text-muted">Recommended for this machine</div>
            {recs.recommendations.map((r) => {
              const p = pulls[r.model];
              const have = installed.some((m) => m.id === r.model || m.id === `${r.model}:latest`);
              return (
                <div key={r.model} className="rounded-md bg-surface px-3 py-2 shadow-rim">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-[12.5px]">{r.model}</span>
                    <Badge tone={r.fits === 'comfortable' ? 'ok' : r.fits === 'tight' ? 'warn' : 'bad'}>{r.fits.replace('_', ' ')}</Badge>
                    <span className="text-[11px] text-muted">~{r.sizeGb} GB</span>
                    <div className="flex-1" />
                    {have ? <Badge tone="violet">installed</Badge> : p && !p.done ? (
                      <Button size="sm" variant="danger" onClick={() => void call('ollama.cancelPull', { model: r.model })}><X size={12} /> Cancel</Button>
                    ) : (
                      <Button size="sm" disabled={r.fits === 'too_large'} onClick={() => setConfirm(r)}><Download size={12} /> Download</Button>
                    )}
                  </div>
                  <div className="mt-0.5 text-[11px] text-muted">{r.purpose}. {r.reason}</div>
                  {p && !p.done && (
                    <div className="mt-1.5">
                      <Progress value={p.total ? (p.completed ?? 0) / p.total : 0} />
                      <div className="mt-0.5 text-[10.5px] text-muted">{p.status}{p.total ? ` · ${((p.completed ?? 0) / 1e9).toFixed(2)} / ${(p.total / 1e9).toFixed(2)} GB` : ''}</div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {others.length > 0 && (
        <section className="rounded-lg bg-void p-3.5 shadow-rim">
          <h4 className="text-[13px] font-medium">Other local servers found</h4>
          {others.map((d) => (
            <div key={d.baseUrl} className="mt-2 flex items-center justify-between rounded-md bg-surface px-3 py-2 shadow-rim">
              <span className="text-[12.5px]">{d.type} <span className="font-mono text-[11px] text-muted">{d.baseUrl}</span> · {d.models.length} model(s)</span>
              {d.models[0] && <Button size="sm" variant="primary" onClick={() => void connect(d.type as 'lmstudio', d.baseUrl, d.models[0]!.id, null)}>Use {d.models[0].id}</Button>}
            </div>
          ))}
        </section>
      )}

      <div className="flex items-center justify-between border-t hairline pt-3">
        <p className="max-w-md text-[11px] text-muted">Without a model you can still browse, search, trace dependencies and read saved knowledge. Cloud providers are added in the Gateway.</p>
        <Button onClick={() => { void updateSettings({ onboardingComplete: true }); onClose(); }}>Continue without a model</Button>
      </div>

      {confirm && (
        <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/70">
          <div className="panel w-[420px] p-5">
            <h3 className="rite text-xs text-violet-pale">Confirm download</h3>
            <p className="mt-3 text-[13px]">Download <span className="font-mono">{confirm.model}</span> (about {confirm.sizeGb} GB) through Ollama?</p>
            <p className="mt-1 text-xs text-muted">{confirm.reason} The download uses your network and disk space. You can cancel at any time.</p>
            <div className="mt-4 flex justify-end gap-2">
              <Button onClick={() => setConfirm(null)}>Not now</Button>
              <Button variant="primary" onClick={() => { void attempt(() => call('ollama.pull', { model: confirm.model, confirmed: true })); setPulls((s) => ({ ...s, [confirm.model]: { model: confirm.model, status: 'starting', completed: null, total: null, done: false } })); setConfirm(null); }}>Download</Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
