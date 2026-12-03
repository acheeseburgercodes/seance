import { motion } from 'motion/react';
import { BookMarked, FileUp, FolderOpen, GraduationCap, Hourglass, Lightbulb, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { ProviderHealth, Workspace, WorkspaceType } from '@shared/types';
import { Glyph, PortalSigil } from '../components/Sigil';
import { Badge, Button, Field, Input, Modal, Select } from '../components/ui';
import { Onboarding } from '../features/providers/Onboarding';
import { call, fmtAgo } from '../lib/api';
import { attempt, useApp } from '../stores/app';

const TYPE_LABEL: Record<WorkspaceType, string> = { code: 'Code project', academic: 'Academic', research: 'Research', concept: 'Concept', general: 'General' };

export function Threshold() {
  const { workspaces, openWorkspace, refresh, settings, providers, runtimes, agents } = useApp();
  const [modal, setModal] = useState<null | 'academic' | 'concept' | 'onboarding'>(null);
  const [health, setHealth] = useState<Record<string, ProviderHealth>>({});
  const [form, setForm] = useState({ name: '', topic: '', subject: '' });
  const [drag, setDrag] = useState(false);

  useEffect(() => { if (settings && !settings.onboardingComplete) setModal('onboarding'); }, [settings?.onboardingComplete]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    for (const p of providers.filter((x) => x.enabled)) void call('providers.test', { id: p.id }).then((h) => setHealth((s) => ({ ...s, [p.id]: h }))).catch(() => undefined);
  }, [providers]);

  const create = async (type: WorkspaceType, name: string, rootPath: string | null, topic: string | null = null, description = '') => {
    const ws = await attempt(() => call('ws.create', { name, type, rootPath, topic, description, icon: type === 'concept' ? 'moon' : type === 'academic' ? 'tome' : 'sigil' }));
    if (ws) { await refresh(); await openWorkspace(ws.id); }
    return ws;
  };

  const openProject = async () => {
    const p = await call('ws.pickFolder');
    if (p) await create('code', p.split(/[\\/]/).pop() || 'Project', p);
  };
  const importDocs = async () => {
    const files = await call('ws.pickFiles');
    if (!files.length) return;
    const ws = await create('research', `Documents ${new Date().toLocaleDateString()}`, null);
    if (ws) { const r = await call('ws.importFiles', { workspaceId: ws.id, paths: files }); if (r.rejected.length) useApp.getState().toast(`${r.rejected.length} file(s) skipped: ${r.rejected[0]!.reason}`, 'error'); }
  };

  const onDrop = async (e: React.DragEvent) => {
    e.preventDefault();
    setDrag(false);
    const paths = [...e.dataTransfer.files].map((f) => window.seance.pathForFile(f)).filter(Boolean);
    if (!paths.length) return;
    if (paths.length === 1) {
      const ws = await call('ws.create', { name: paths[0]!.split(/[\\/]/).pop() || 'Project', type: 'code', rootPath: paths[0]!, icon: 'sigil' }).catch(() => null);
      if (ws) { await refresh(); await openWorkspace(ws.id); return; }
    }
    const ws = await create('research', `Dropped documents`, null);
    if (ws) await attempt(() => call('ws.importFiles', { workspaceId: ws.id, paths }));
  };

  const recent = workspaces.slice(0, 8);
  const last = workspaces.find((w) => w.lastOpenedAt);
  const modelAgents = agents.filter((a) => !a.deterministic && a.enabled);
  const ready = modelAgents.filter((a) => a.providerId || a.runtimeId !== 'native').length;

  return (
    <div className={`flex h-full ${drag ? 'bg-violet-deep/5' : ''}`} onDragOver={(e) => { e.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)} onDrop={(e) => void onDrop(e)}>
      <div className="flex flex-1 flex-col items-center justify-center px-8">
        <PortalSigil size={290} awake onClick={() => (last ? void openWorkspace(last.id, 'resurrection') : void openProject())} />
        <motion.h1 className="rite mt-6 text-[34px] text-moon glow-text" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.3 }}>Séance</motion.h1>
        <p className="script mt-1 text-lg italic text-muted">Every question summons a deeper understanding.</p>
        <div className="mt-8 grid w-[620px] grid-cols-3 gap-2.5">
          <Action icon={<FolderOpen size={16} />} label="Open project" sub="A code folder" onClick={() => void openProject()} />
          <Action icon={<FileUp size={16} />} label="Import documents" sub="PDF, DOCX, PPTX, XLSX…" onClick={() => void importDocs()} />
          <Action icon={<GraduationCap size={16} />} label="Academic workspace" sub="A subject or course" onClick={() => setModal('academic')} />
          <Action icon={<Lightbulb size={16} />} label="Learn a concept" sub="No files needed" onClick={() => setModal('concept')} />
          <Action icon={<Hourglass size={16} />} label="Resume" sub={last ? last.name : 'No previous session'} disabled={!last} onClick={() => last && void openWorkspace(last.id, 'resurrection')} />
          <Action icon={<BookMarked size={16} />} label="Connect intelligence" sub="Local or cloud models" onClick={() => setModal('onboarding')} />
        </div>
        <p className="mt-4 text-[11px] text-muted/70">Drop a folder or files anywhere here to begin.</p>
      </div>

      <aside className="flex w-[340px] shrink-0 flex-col gap-3 border-l hairline bg-void/40 p-4">
        <div className="panel p-3.5">
          <h3 className="rite text-[10.5px] text-violet-pale/80">Connected intelligence</h3>
          <div className="mt-2 space-y-1.5 text-[12.5px]">
            {providers.length === 0 && <p className="text-xs text-muted">No model providers. Offline file intelligence is available.</p>}
            {providers.map((p) => (
              <div key={p.id} className="flex items-center justify-between">
                <span className="truncate">{p.name} <span className="font-mono text-[11px] text-muted">{p.defaultModel}</span></span>
                <Badge tone={!health[p.id] ? 'muted' : health[p.id]!.ok ? 'ok' : 'bad'} title={health[p.id]?.message}>{!health[p.id] ? '…' : health[p.id]!.ok ? `${health[p.id]!.latencyMs} ms` : health[p.id]!.status.replace('_', ' ')}</Badge>
              </div>
            ))}
            {runtimes.filter((r) => r.type !== 'native').map((r) => (
              <div key={r.id} className="flex items-center justify-between"><span>{r.name}</span><Badge tone="violet">{r.type}</Badge></div>
            ))}
            <p className="pt-1 text-[11px] text-muted">{ready} of {modelAgents.length} model-backed entities have a model. Wraith, Archivist and Sentinel always work offline.</p>
          </div>
        </div>
        <div className="panel min-h-0 flex-1 overflow-auto p-3.5">
          <h3 className="rite text-[10.5px] text-violet-pale/80">Recent workspaces</h3>
          <ul className="mt-2 space-y-1">
            {recent.map((w) => <RecentItem key={w.id} w={w} onOpen={() => void openWorkspace(w.id)} onDelete={async () => { if (confirm(`Remove "${w.name}" from SÉANCE? Its index, memory and conversations are deleted. Your files are not touched.`)) { await call('ws.delete', { id: w.id }); await refresh(); } }} />)}
            {!recent.length && <li className="text-xs text-muted">None yet.</li>}
          </ul>
        </div>
      </aside>

      <Modal open={modal === 'onboarding'} onClose={() => setModal(null)} title="Awaken the intelligence" width={680}><Onboarding onClose={() => setModal(null)} /></Modal>
      <Modal open={modal === 'academic'} onClose={() => setModal(null)} title="New academic workspace">
        <div className="space-y-3">
          <Field label="Subject or course"><Input autoFocus value={form.subject} onChange={(e) => setForm({ ...form, subject: e.target.value })} placeholder="e.g. Signals and Systems" /></Field>
          <p className="text-xs text-muted">Import lecture notes, slides and papers next. Explanations grounded in them are marked separately from general knowledge.</p>
          <div className="flex justify-end gap-2">
            <Button onClick={() => setModal(null)}>Cancel</Button>
            <Button variant="primary" disabled={!form.subject.trim()} onClick={async () => { setModal(null); const ws = await create('academic', form.subject.trim(), null, form.subject.trim()); if (ws) { const files = await call('ws.pickFiles'); if (files.length) await call('ws.importFiles', { workspaceId: ws.id, paths: files }); } }}>Create and import material</Button>
          </div>
        </div>
      </Modal>
      <Modal open={modal === 'concept'} onClose={() => setModal(null)} title="Learn a concept">
        <form className="space-y-3" onSubmit={async (e) => { e.preventDefault(); setModal(null); const ws = await create('concept', form.topic.trim(), null, form.topic.trim()); if (ws) window.dispatchEvent(new CustomEvent('seance:generate-concepts', { detail: { workspaceId: ws.id, topic: form.topic.trim() } })); }}>
          <Field label="Topic"><Input autoFocus value={form.topic} onChange={(e) => setForm({ ...form, topic: e.target.value })} placeholder="Fourier series, operating systems, electromagnetism…" /></Field>
          <Field label="Suggestions"><Select onChange={(e) => setForm({ ...form, topic: e.target.value })} value=""><option value="">Choose…</option>{['Quantum computing', 'Operating systems', 'Fourier series', 'Machine learning', 'Data structures', 'Electromagnetism', 'Computer organisation', 'Psychology', 'Economics'].map((t) => <option key={t}>{t}</option>)}</Select></Field>
          <div className="flex justify-end gap-2"><Button type="button" onClick={() => setModal(null)}>Cancel</Button><Button variant="primary" type="submit" disabled={!form.topic.trim()}>Begin</Button></div>
        </form>
      </Modal>
    </div>
  );
}

function Action({ icon, label, sub, onClick, disabled }: { icon: React.ReactNode; label: string; sub: string; onClick: () => void; disabled?: boolean }) {
  return (
    <motion.button whileHover={{ y: -2 }} whileTap={{ scale: 0.98 }} disabled={disabled} onClick={onClick}
      className="panel group flex items-start gap-3 p-3.5 text-left transition-shadow hover:shadow-[inset_0_0_0_1px_#5522A8,0_0_24px_-10px_rgba(167,121,255,0.6)] disabled:opacity-40">
      <span className="mt-0.5 text-violet-spectral">{icon}</span>
      <span><span className="block text-[13px] font-medium">{label}</span><span className="block truncate text-[11px] text-muted">{sub}</span></span>
    </motion.button>
  );
}

function RecentItem({ w, onOpen, onDelete }: { w: Workspace; onOpen: () => void; onDelete: () => void }) {
  return (
    <li className="group flex items-center gap-2.5 rounded-md px-2 py-2 hover:bg-surface">
      <Glyph name={w.icon} size={18} color="#8950E6" />
      <button className="min-w-0 flex-1 text-left" onClick={onOpen}>
        <div className="truncate text-[13px]">{w.name}</div>
        <div className="text-[11px] text-muted">{TYPE_LABEL[w.type]} · {fmtAgo(w.lastOpenedAt ?? w.createdAt)}</div>
      </button>
      <button aria-label={`Remove ${w.name}`} onClick={onDelete} className="text-muted opacity-0 hover:text-bad group-hover:opacity-100"><Trash2 size={13} /></button>
    </li>
  );
}
