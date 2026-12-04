import { motion } from 'motion/react';
import type { AgentConfig } from '@shared/types';
import { AgentSigil } from '../../components/Sigil';
import type { ExecutionView } from '../../stores/executions';

/**
 * Ceremonial view of a real execution plan. Positions come from the plan's dependency depth; edges are the
 * plan's actual dependencies; pulses travel only along edges whose target step is active.
 */
export function Constellation({ v, agents, supervisorId }: { v: ExecutionView | null; agents: AgentConfig[]; supervisorId: string }) {
  const W = 640, H = 520, cx = W / 2, cy = H / 2;
  const sup = agents.find((a) => a.id === supervisorId);
  const steps = v?.plan?.steps ?? [];
  const depth = new Map<string, number>();
  const d = (id: string): number => {
    if (depth.has(id)) return depth.get(id)!;
    const s = steps.find((x) => x.id === id);
    const val = s && s.dependsOn.length ? 1 + Math.max(...s.dependsOn.map(d)) : 0;
    depth.set(id, val);
    return val;
  };
  steps.forEach((s) => d(s.id));
  const n = Math.max(steps.length, 1);
  const pos = new Map(steps.map((s, i) => {
    const a = -Math.PI / 2 + (Math.PI * 2 * i) / n;
    const r = 175 + (depth.get(s.id)! % 2) * 18;
    return [s.id, { x: cx + Math.cos(a) * r, y: cy + Math.sin(a) * r }];
  }));
  const anyActive = steps.some((s) => v?.steps[s.id]?.state === 'active');

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="h-full w-full" role="img" aria-label="Execution constellation">
      <defs>
        <radialGradient id="core" cx="50%" cy="50%" r="50%"><stop offset="0%" stopColor="#9d8cf2" stopOpacity="0.35" /><stop offset="100%" stopColor="#9d8cf2" stopOpacity="0" /></radialGradient>
      </defs>
      <circle cx={cx} cy={cy} r={205} stroke="#26262b" strokeDasharray="2 8" fill="none" />
      <circle cx={cx} cy={cy} r={120} stroke="#1c1c20" fill="none" />
      <circle cx={cx} cy={cy} r={70} fill="url(#core)" opacity={anyActive ? 1 : 0.35} />
      {/* supervisor links */}
      {steps.map((s) => {
        const p = pos.get(s.id)!;
        const st = v?.steps[s.id]?.state ?? 'dormant';
        return <line key={`sup-${s.id}`} x1={cx} y1={cy} x2={p.x} y2={p.y} stroke={st === 'active' ? '#3b3466' : '#1a1a1e'} strokeWidth={1} />;
      })}
      {/* dependency edges */}
      {steps.flatMap((s) => s.dependsOn.map((dep) => {
        const a = pos.get(dep), b = pos.get(s.id);
        if (!a || !b) return null;
        const st = v?.steps[s.id]?.state;
        const done = v?.steps[dep]?.state === 'completed';
        const path = `M${a.x},${a.y} Q${cx},${cy} ${b.x},${b.y}`;
        return (
          <g key={`${dep}-${s.id}`}>
            <path d={path} fill="none" stroke={done ? '#9d8cf2' : '#26262b'} strokeOpacity={done ? 0.7 : 1} strokeWidth={1.2} />
            {st === 'active' && (
              <circle r={3} fill="#d9d2ff">
                <animateMotion dur="1.6s" repeatCount="indefinite" path={path} />
              </circle>
            )}
          </g>
        );
      }))}
      {/* supervisor */}
      <foreignObject x={cx - 34} y={cy - 34} width={68} height={68}>
        <div className="flex h-full items-center justify-center">{sup && <AgentSigil avatar={sup.avatar} accent={sup.accent} state={v?.status === 'running' ? 'active' : v ? 'completed' : 'dormant'} size={60} label={sup.name} />}</div>
      </foreignObject>
      <text x={cx} y={cy + 48} textAnchor="middle" className="fill-[#8b8b94] text-[10px]" style={{ letterSpacing: '0.14em' }}>{sup?.name.toUpperCase()}</text>
      {/* steps */}
      {steps.map((s) => {
        const p = pos.get(s.id)!;
        const a = agents.find((x) => x.id === s.agentId);
        const sv = v?.steps[s.id];
        const st = sv?.state ?? 'dormant';
        const toolCount = sv?.tools.filter((t) => !t.done).length ?? 0;
        return (
          <g key={s.id}>
            {st === 'active' && toolCount > 0 && Array.from({ length: Math.min(3, toolCount) }, (_, i) => (
              <motion.circle key={i} r={2.5} cx={p.x + 30} cy={p.y} initial={{ cx: p.x + 30, cy: p.y }} fill={a?.accent ?? '#b4a5ff'} animate={{ cx: [p.x + 30, p.x, p.x - 30, p.x, p.x + 30], cy: [p.y, p.y + 30, p.y, p.y - 30, p.y] }} transition={{ duration: 2.4, repeat: Infinity, ease: 'linear', delay: i * 0.8 }} />
            ))}
            <foreignObject x={p.x - 26} y={p.y - 26} width={52} height={52}>
              <div className="flex h-full items-center justify-center">{a ? <AgentSigil avatar={a.avatar} accent={a.accent} state={st} size={46} label={a.name} /> : <span className="text-[10px] text-muted">{s.agentId}</span>}</div>
            </foreignObject>
            <text x={p.x} y={p.y + 40} textAnchor="middle" className="fill-[#ececef] text-[11px]">{a?.name.replace(/^The /, '') ?? s.agentId}</text>
            <text x={p.x} y={p.y + 53} textAnchor="middle" className="fill-[#8b8b94] text-[9.5px]">{st}{sv?.subagents.length ? ` · ${sv.subagents.length} subagent(s)` : ''}</text>
          </g>
        );
      })}
      {!steps.length && <text x={cx} y={cy + 110} textAnchor="middle" className="fill-[#8b8b94] text-[12px]">The circle is quiet. Ask a question to begin a séance.</text>}
    </svg>
  );
}
