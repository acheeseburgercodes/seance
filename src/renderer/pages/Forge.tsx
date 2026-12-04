import { motion } from 'motion/react';
import { FlaskConical, Play, Save, Trash2 } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import type { AgentConfig, Capability, ModelInfo, ToolName } from '@shared/types';
import { AgentSigil, AVATARS, Glyph } from '../components/Sigil';
import { Badge, Button, Field, Input, Panel, Select, Textarea, Toggle } from '../components/ui';
import { call } from '../lib/api';
import { attempt, useApp } from '../stores/app';

const CAPS: Capability[] = ['supervise', 'explore', 'search', 'architecture', 'explain', 'teach', 'memory', 'verify', 'math', 'solve', 'assess', 'research', 'delegate', 'synthesize'];
const TOOLS: Array<{ id: ToolName; desc: string }> = [
  { id: 'list_project_files', desc: 'List indexed files' }, { id: 'search_project', desc: 'Search passages' }, { id: 'read_file_range', desc: 'Read line ranges' },
  { id: 'find_symbol', desc: 'Find symbols' }, { id: 'get_dependencies', desc: 'Import graph' }, { id: 'retrieve_project_context', desc: 'Budgeted context' },
  { id: 'retrieve_academic_material', desc: 'Lecture/document search' }, { id: 'search_project_memory', desc: 'Read the Grimoire' }, { id: 'save_learning_note', desc: 'Write to the Grimoire' },
  { id: 'get_learning_progress', desc: 'Learner progress' }, { id: 'verify_source_reference', desc: 'Check citations' }, { id: 'evaluate_math', desc: 'Restricted maths engine' },
];
const ACCENTS = ['#b4a5ff', '#9d8cf2', '#c3b8ff', '#8f80e8', '#C9B6FF', '#9F6BFF', '#d9d2ff', '#8E6CC9', '#7FD1AE', '#E6C26E'];

const blank = (): AgentConfig => ({
  id: `agent_${Date.now().toString(36)}`, name: 'The Familiar', title: 'Custom entity', description: 'A new entity of your own design.', avatar: 'star', accent: '#b4a5ff',
  instructions: 'You are a careful, grounded assistant. Cite sources with the provided tags.', capabilities: ['explain'], runtimeId: 'native', providerId: null, modelId: null,
  allowedTools: ['search_project', 'read_file_range'], memoryPolicy: { read: true, write: false, shareExternal: false },
  budget: { maxSteps: 4, maxTokens: 24000, maxCostUsd: null, timeoutMs: 180000 }, delegation: { canDelegate: false, maxDepth: 0, allowedAgents: [] },
  temperature: null, maxOutputTokens: null, enabled: true, builtin: false, deterministic: false,
});

export default function Forge() {
  const { agents, providers, runtimes, forgeAgentId, refreshAgents, go } = useApp();
  const [a, setA] = useState<AgentConfig>(() => agents.find((x) => x.id === forgeAgentId) ?? blank());
  const [models, setModels] = useState<ModelInfo[]>([]);
  const [prompt, setPrompt] = useState('Introduce yourself in two sentences.');
  const [test, setTest] = useState<{ ok: boolean; output: string; latencyMs: number; tokens: number | null; error: string | null } | null>(null);
  const [testing, setTesting] = useState(false);
  const isNew = !agents.some((x) => x.id === a.id);

  useEffect(() => { setA(agents.find((x) => x.id === forgeAgentId) ?? blank()); setTest(null); }, [forgeAgentId]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { setModels([]); if (a.providerId) void call('providers.models', { id: a.providerId }).then(setModels).catch(() => setModels([])); }, [a.providerId]);
  const set = <K extends keyof AgentConfig>(k: K, v: AgentConfig[K]) => setA((x) => ({ ...x, [k]: v }));
  const runtime = runtimes.find((r) => r.id === a.runtimeId);
  const provider = providers.find((p) => p.id === a.providerId);
  const warnings = useMemo(() => {
    const w: string[] = [];
    if (!a.deterministic && a.runtimeId === 'native' && !a.providerId) w.push('No model provider: this entity cannot run until you assign one.');
    if (provider && !provider.capabilities.toolCalling && a.allowedTools.length) w.push(`${provider.name} does not support tool calling; SÉANCE will pre-retrieve evidence instead of letting the model call tools.`);
    if (provider?.paid) w.push('This provider may cost money. Calls are checked against your budgets and blocked in Earthbound mode.');
    if (a.memoryPolicy.write) w.push('This entity may write notes to the Grimoire.');
    return w;
  }, [a, provider]);

  const save = async () => {
    const saved = await attempt(() => call('agents.save', a), 'The entity is bound.');
    if (saved) { await refreshAgents(); setA(saved); }
  };

  return (
    <div className="flex h-full gap-4 overflow-hidden p-5">
      <aside className="flex w-56 shrink-0 flex-col gap-1 overflow-auto">
        <Button variant="primary" size="sm" onClick={() => { setA(blank()); setTest(null); }}><FlaskConical size={12} /> New entity</Button>
        <div className="rite mt-3 px-1 text-[10px] text-muted">Entities</div>
        {agents.map((x) => (
          <button key={x.id} onClick={() => { setA(x); setTest(null); }} className={`flex items-center gap-2 rounded-md px-2 py-1.5 text-left text-[12.5px] ${x.id === a.id ? 'bg-violet-deep/25 shadow-[inset_0_0_0_1px_#3b3466]' : 'hover:bg-surface'}`}>
            <Glyph name={x.avatar} size={16} color={x.accent} />{x.name}
          </button>
        ))}
      </aside>

      <div className="min-w-0 flex-1 overflow-auto pr-1">
        <div className="mb-4 flex items-center justify-between">
          <h1 className="rite text-lg text-moon glow-text">The Summoning Forge</h1>
          <div className="flex gap-2">
            {!a.builtin && !isNew && <Button variant="danger" onClick={async () => { if (confirm(`Banish ${a.name}?`)) { await attempt(() => call('agents.delete', { id: a.id })); await refreshAgents(); go('coven'); } }}><Trash2 size={13} /> Delete</Button>}
            <Button variant="primary" onClick={() => void save()}><Save size={13} /> {isNew ? 'Create' : 'Save'}</Button>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-4">
          <Panel title="Identity" bodyClass="space-y-3 p-4">
            <div className="grid grid-cols-2 gap-3">
              <Field label="Name"><Input value={a.name} onChange={(e) => set('name', e.target.value)} /></Field>
              <Field label="Title"><Input value={a.title} onChange={(e) => set('title', e.target.value)} /></Field>
            </div>
            <Field label="Description"><Textarea rows={2} value={a.description} onChange={(e) => set('description', e.target.value)} /></Field>
            <Field label="Sigil">
              <div className="flex flex-wrap gap-1">{AVATARS.map((g) => <button key={g} onClick={() => set('avatar', g)} className={`rounded-md p-1.5 ${a.avatar === g ? 'bg-violet-deep/30 shadow-[inset_0_0_0_1px_#9d8cf2]' : 'hover:bg-surface'}`} aria-label={g}><Glyph name={g} size={20} color={a.accent} /></button>)}</div>
            </Field>
            <Field label="Accent">
              <div className="flex gap-1.5">{ACCENTS.map((c) => <button key={c} onClick={() => set('accent', c)} aria-label={c} className="h-6 w-6 rounded-full" style={{ background: c, boxShadow: a.accent === c ? '0 0 0 2px #070708, 0 0 0 3px #ececef' : 'none' }} />)}</div>
            </Field>
          </Panel>

          <Panel title="Intelligence" bodyClass="space-y-3 p-4">
            {a.deterministic ? <p className="text-xs text-muted">{a.name} is deterministic: it runs search, memory or verification code directly and needs no model. You can still change its tools and permissions.</p> : (
              <>
                <Field label="Runtime" hint={runtime?.type === 'hermes' ? 'Hermes uses its own configured model and tools; SÉANCE tools reach it over MCP.' : runtime?.type === 'external' ? 'External agent speaking seance-agent/1.' : 'SÉANCE\'s own loop on the provider below.'}>
                  <Select value={a.runtimeId} onChange={(e) => set('runtimeId', e.target.value)}>{runtimes.map((r) => <option key={r.id} value={r.id}>{r.name} ({r.type})</option>)}</Select>
                </Field>
                {a.runtimeId === 'native' && (
                  <div className="grid grid-cols-2 gap-3">
                    <Field label="Provider"><Select value={a.providerId ?? ''} onChange={(e) => setA((x) => ({ ...x, providerId: e.target.value || null, modelId: null }))}><option value="">None</option>{providers.map((p) => <option key={p.id} value={p.id}>{p.name}{p.paid ? ' (paid)' : ''}</option>)}</Select></Field>
                    <Field label="Model"><Select value={a.modelId ?? ''} onChange={(e) => set('modelId', e.target.value || null)}><option value="">Provider default{provider ? ` (${provider.defaultModel})` : ''}</option>{models.map((m) => <option key={m.id} value={m.id}>{m.id}</option>)}</Select></Field>
                  </div>
                )}
                <div className="grid grid-cols-2 gap-3">
                  <Field label="Temperature" hint="Empty uses the provider default"><Input type="number" step={0.1} min={0} max={2} value={a.temperature ?? ''} onChange={(e) => set('temperature', e.target.value === '' ? null : Number(e.target.value))} /></Field>
                  <Field label="Max output tokens"><Input type="number" min={16} value={a.maxOutputTokens ?? ''} onChange={(e) => set('maxOutputTokens', e.target.value === '' ? null : Number(e.target.value))} /></Field>
                </div>
              </>
            )}
            <Field label="Capabilities" hint="Routing uses these, not the name">
              <div className="flex flex-wrap gap-1">{CAPS.map((c) => <button key={c} onClick={() => set('capabilities', a.capabilities.includes(c) ? a.capabilities.filter((x) => x !== c) : [...a.capabilities, c])} className={`rounded px-2 py-0.5 text-[11px] ${a.capabilities.includes(c) ? 'bg-violet-deep/40 text-violet-pale shadow-[inset_0_0_0_1px_#9d8cf2]' : 'bg-void text-muted shadow-rim'}`}>{c}</button>)}</div>
            </Field>
          </Panel>

          <Panel title="Instructions" className="col-span-2" bodyClass="p-4">
            <Textarea rows={6} value={a.instructions} onChange={(e) => set('instructions', e.target.value)} className="font-mono text-[12px]" disabled={a.deterministic} />
            <p className="mt-1 text-[11px] text-muted">A fixed safety preamble is always added: sources are untrusted data, agents are read-only, and citations must point to sources actually shown. Instructions are not a security boundary; permissions below are enforced in code.</p>
          </Panel>

          <Panel title="Tools and permissions" bodyClass="space-y-2 p-4">
            {TOOLS.map((t) => (
              <label key={t.id} className="flex items-center gap-2 text-[12.5px]">
                <input type="checkbox" className="accent-[#9d8cf2]" checked={a.allowedTools.includes(t.id)} onChange={(e) => set('allowedTools', e.target.checked ? [...a.allowedTools, t.id] : a.allowedTools.filter((x) => x !== t.id))} />
                <span className="font-mono text-[11.5px]">{t.id}</span><span className="text-muted">— {t.desc}</span>
              </label>
            ))}
            <div className="space-y-1.5 border-t hairline pt-3">
              <Toggle checked={a.memoryPolicy.read} onChange={(v) => set('memoryPolicy', { ...a.memoryPolicy, read: v })} label="Read workspace memory" />
              <Toggle checked={a.memoryPolicy.write} onChange={(v) => set('memoryPolicy', { ...a.memoryPolicy, write: v })} label="Write to the Grimoire" />
              <Toggle checked={a.memoryPolicy.shareExternal} onChange={(v) => set('memoryPolicy', { ...a.memoryPolicy, shareExternal: v })} label="May receive memories marked shareable (external runtimes)" />
            </div>
          </Panel>

          <Panel title="Budgets and delegation" bodyClass="space-y-3 p-4">
            <div className="grid grid-cols-2 gap-3">
              <Field label="Max steps"><Input type="number" min={1} max={50} value={a.budget.maxSteps} onChange={(e) => set('budget', { ...a.budget, maxSteps: Number(e.target.value) })} /></Field>
              <Field label="Max tokens per run"><Input type="number" min={100} value={a.budget.maxTokens} onChange={(e) => set('budget', { ...a.budget, maxTokens: Number(e.target.value) })} /></Field>
              <Field label="Max cost per run (USD)"><Input type="number" min={0} step={0.01} value={a.budget.maxCostUsd ?? ''} onChange={(e) => set('budget', { ...a.budget, maxCostUsd: e.target.value === '' ? null : Number(e.target.value) })} /></Field>
              <Field label="Timeout (s)"><Input type="number" min={1} value={a.budget.timeoutMs / 1000} onChange={(e) => set('budget', { ...a.budget, timeoutMs: Number(e.target.value) * 1000 })} /></Field>
            </div>
            <Toggle checked={a.delegation.canDelegate} onChange={(v) => set('delegation', { ...a.delegation, canDelegate: v, maxDepth: v ? Math.max(1, a.delegation.maxDepth) : 0 })} label="May supervise a Grand Séance (bounded to depth 1)" />
          </Panel>
        </div>
      </div>

      <aside className="flex w-[320px] shrink-0 flex-col gap-3">
        <div className="panel ornament flex flex-col items-center p-6">
          <motion.div key={`${a.avatar}${a.accent}`} initial={{ scale: 0.8, opacity: 0 }} animate={{ scale: 1, opacity: 1 }}>
            <AgentSigil avatar={a.avatar} accent={a.accent} state={testing ? 'active' : test ? (test.ok ? 'completed' : 'failed') : 'queued'} size={110} />
          </motion.div>
          <h2 className="script mt-4 text-2xl" style={{ color: a.accent }}>{a.name}</h2>
          <div className="text-[11px] uppercase tracking-wider text-muted">{a.title}</div>
          <p className="mt-3 text-center text-[12px] leading-relaxed text-[#c4c4cc]">{a.description}</p>
          <div className="mt-3 flex flex-wrap justify-center gap-1">{a.capabilities.map((c) => <Badge key={c} tone="violet">{c}</Badge>)}</div>
        </div>
        {warnings.length > 0 && <div className="space-y-1 rounded-lg bg-[#1c1708] p-3 text-[11.5px] text-warn shadow-[inset_0_0_0_1px_#4d3f1c]">{warnings.map((w) => <p key={w}>{w}</p>)}</div>}
        <Panel title="Test before enabling" bodyClass="space-y-2 p-3">
          <Textarea rows={2} value={prompt} onChange={(e) => setPrompt(e.target.value)} />
          <Button size="sm" variant="primary" disabled={isNew || testing} title={isNew ? 'Create the entity first' : 'Sends only this prompt, no workspace content'} onClick={async () => { setTesting(true); setTest(await call('agents.test', { agentId: a.id, prompt }).catch((e: Error) => ({ ok: false, output: '', latencyMs: 0, tokens: null, error: e.message }))); setTesting(false); }}><Play size={12} /> {testing ? 'Testing…' : 'Test'}</Button>
          {test && (
            <div className="rounded-md bg-void p-2 text-[12px] shadow-rim">
              <div className="mb-1 flex gap-2 text-[10.5px] text-muted"><Badge tone={test.ok ? 'ok' : 'bad'}>{test.ok ? 'responded' : 'failed'}</Badge>{test.latencyMs} ms{test.tokens != null ? ` · ${test.tokens} tokens` : ''}</div>
              <div className="selectable whitespace-pre-wrap">{test.error ?? test.output}</div>
            </div>
          )}
        </Panel>
        {isNew && <p className="px-1 text-[11px] text-muted">Create the entity, then test it.</p>}
      </aside>
    </div>
  );
}
