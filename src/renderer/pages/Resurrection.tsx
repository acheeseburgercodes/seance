import { motion } from 'motion/react';
import { FileDiff, MessageSquare, RefreshCw, Sparkles } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { ResurrectionReport } from '@shared/types';
import { Badge, Button, Empty, Panel } from '../components/ui';
import { call, fmtAgo } from '../lib/api';
import { attempt, useApp } from '../stores/app';

export default function Resurrection() {
  const { workspace, openSource, setConversation, setConcept, go } = useApp();
  const [r, setR] = useState<ResurrectionReport | null>(null);
  useEffect(() => { if (workspace) void call('res.report', { workspaceId: workspace.id }).then(setR); }, [workspace]);
  if (!workspace) return <Empty title="Choose a workspace to resurrect" />;
  if (!r) return <Empty title="Reading the traces you left…" />;
  return (
    <div className="h-full overflow-auto">
      <div className="mx-auto max-w-5xl px-8 py-10">
        <motion.h1 initial={{ opacity: 0, letterSpacing: '0.4em' }} animate={{ opacity: 1, letterSpacing: '0.14em' }} className="rite text-2xl text-moon glow-text">Resurrection</motion.h1>
        <p className="script mt-1 text-lg italic text-muted">{workspace.name} — last visited {fmtAgo(r.lastOpenedAt)}.</p>
        <div className="mt-6 grid grid-cols-3 gap-4">
          <Panel title="Where to resume" className="col-span-2" bodyClass="space-y-2 p-4">
            {r.recommendations.map((t) => <div key={t} className="flex gap-2 text-[13.5px]"><Sparkles size={14} className="mt-0.5 shrink-0 text-violet-spectral" />{t}</div>)}
            <div className="flex flex-wrap gap-2 pt-2">
              {r.lastOpenFile && <Button onClick={() => openSource({ relPath: r.lastOpenFile! })}>Open {r.lastOpenFile.split('/').pop()}</Button>}
              {r.lastConversation && <Button onClick={() => { setConversation(r.lastConversation!.id); go('crypt'); }}><MessageSquare size={13} /> Continue “{r.lastConversation.title.slice(0, 40)}”</Button>}
              {r.lastConcept && <Button onClick={() => { setConcept(r.lastConcept!.id); go('athenaeum'); }}>Resume {r.lastConcept.name}</Button>}
              {r.changedFiles.length > 0 && <Button variant="primary" onClick={() => void attempt(() => call('index.start', { workspaceId: workspace.id, full: false }), 'Reindexing changed files.')}><RefreshCw size={13} /> Reindex changes</Button>}
            </div>
          </Panel>
          <Panel title="Last conversation" bodyClass="p-4 text-[12.5px] text-[#c4c4cc]">{r.lastConversation?.lastMessage ? `${r.lastConversation.lastMessage}…` : 'None yet.'}</Panel>
          <Panel title={`Changed since last visit (${r.changedFiles.length})`} className="col-span-2" bodyClass="max-h-80 overflow-auto p-3">
            {r.changedFiles.map((f) => (
              <button key={f.relPath} onClick={() => openSource({ relPath: f.relPath })} className="flex w-full items-center gap-2 rounded px-2 py-1 text-left text-[12.5px] hover:bg-surface">
                <FileDiff size={13} className="text-violet/80" /><span className="flex-1 truncate font-mono text-[11.5px]">{f.relPath}</span><Badge tone={f.change === 'deleted' ? 'bad' : 'warn'}>{f.change}</Badge>
              </button>
            ))}
            {!r.changedFiles.length && <p className="text-xs text-muted">Nothing changed{workspace.rootPath ? '' : ' (no files in this workspace)'}.</p>}
          </Panel>
          <Panel title={`Stale knowledge (${r.staleMemories.length})`} bodyClass="max-h-80 overflow-auto p-3">
            {r.staleMemories.map((m) => <button key={m.id} onClick={() => go('grimoire')} className="block w-full truncate rounded px-2 py-1 text-left text-[12.5px] hover:bg-surface">{m.title}</button>)}
            {!r.staleMemories.length && <p className="text-xs text-muted">All saved knowledge matches the current sources.</p>}
          </Panel>
        </div>
      </div>
    </div>
  );
}
