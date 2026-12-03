import type { AgentConfig } from '@shared/types';
import type { WorkflowDef } from '@shared/schemas';
import type { ValidationIssue } from '@shared/ipc';
import type { DB } from '../../database/db';
import { json } from '../../database/db';
import { newId, now } from '../../util';

export class WorkflowStore {
  constructor(private readonly db: DB) {}

  list(): Array<WorkflowDef & { id: string; updatedAt: number }> {
    return (this.db.prepare('SELECT id, definition, updated_at FROM workflows ORDER BY updated_at DESC').all() as Array<{ id: string; definition: string; updated_at: number }>)
      .map((r) => ({ ...json<WorkflowDef>(r.definition, { name: '', description: '', nodes: [], edges: [] }), id: r.id, updatedAt: r.updated_at }));
  }

  get(id: string): WorkflowDef | null {
    return this.list().find((w) => w.id === id) ?? null;
  }

  save(wf: WorkflowDef): WorkflowDef & { id: string; updatedAt: number } {
    const id = wf.id ?? newId('ritual');
    const t = now();
    this.db.prepare('INSERT INTO workflows (id, definition, updated_at) VALUES (?,?,?) ON CONFLICT(id) DO UPDATE SET definition = excluded.definition, updated_at = excluded.updated_at').run(id, JSON.stringify({ ...wf, id }), t);
    return { ...wf, id, updatedAt: t };
  }

  delete(id: string): void {
    this.db.prepare('DELETE FROM workflows WHERE id = ?').run(id);
  }
}

/** Static validation of a Ritual: connections, cycles, capabilities and required fields. */
export function validateWorkflow(wf: WorkflowDef, agents: AgentConfig[], usable: (a: AgentConfig) => boolean): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  const ids = new Set(wf.nodes.map((n) => n.id));
  if (!wf.nodes.length) issues.push({ nodeId: null, message: 'The ritual has no nodes.', severity: 'error' });
  if (!wf.nodes.some((n) => n.type === 'output')) issues.push({ nodeId: null, message: 'Add an Output node to mark the final answer.', severity: 'warning' });
  for (const e of wf.edges) {
    if (!ids.has(e.source) || !ids.has(e.target)) issues.push({ nodeId: null, message: `Edge ${e.id} connects a missing node.`, severity: 'error' });
    if (e.source === e.target) issues.push({ nodeId: e.source, message: 'A node cannot connect to itself.', severity: 'error' });
  }
  const incoming = (id: string) => wf.edges.filter((e) => e.target === id);
  const outgoing = (id: string) => wf.edges.filter((e) => e.source === id);
  for (const n of wf.nodes) {
    if (n.type === 'agent') {
      const a = agents.find((x) => x.id === n.data.agentId);
      if (!a) issues.push({ nodeId: n.id, message: 'Choose an agent for this node.', severity: 'error' });
      else if (!a.enabled) issues.push({ nodeId: n.id, message: `${a.name} is disabled.`, severity: 'error' });
      else if (!usable(a)) issues.push({ nodeId: n.id, message: `${a.name} has no usable runtime or model provider in the current Essence mode.`, severity: 'error' });
    }
    if (n.type === 'condition') {
      if (!n.data.condition) issues.push({ nodeId: n.id, message: 'Condition needs a text or regular expression to test.', severity: 'error' });
      if (incoming(n.id).length !== 1) issues.push({ nodeId: n.id, message: 'A condition needs exactly one input.', severity: 'error' });
      const labels = outgoing(n.id).map((e) => e.label);
      if (!labels.length) issues.push({ nodeId: n.id, message: 'Connect the condition\'s true and/or false branch.', severity: 'error' });
      if (labels.some((l) => !l)) issues.push({ nodeId: n.id, message: 'Label each branch of the condition as true or false.', severity: 'error' });
      if (n.data.condition) { try { new RegExp(n.data.condition); } catch { issues.push({ nodeId: n.id, message: 'Condition is not a valid regular expression; it will be matched as plain text.', severity: 'warning' }); } }
    }
    if (n.type === 'retrieval' && !n.data.query) issues.push({ nodeId: n.id, message: 'Retrieval uses the user request as its query.', severity: 'warning' });
    if (n.type !== 'agent' && n.type !== 'retrieval' && n.type !== 'memory' && incoming(n.id).length === 0) issues.push({ nodeId: n.id, message: `${n.type} node has no input.`, severity: 'error' });
    if (n.type === 'condition' && wf.edges.filter((e) => e.source === n.id && wf.nodes.find((x) => x.id === e.target)?.type === 'condition').length) {
      issues.push({ nodeId: n.id, message: 'Chained conditions are not supported; put an agent between them.', severity: 'error' });
    }
  }
  // Cycle detection
  const state = new Map<string, number>();
  const visit = (id: string): boolean => {
    if (state.get(id) === 1) return false;
    if (state.get(id) === 2) return true;
    state.set(id, 1);
    for (const e of outgoing(id)) if (!visit(e.target)) return false;
    state.set(id, 2);
    return true;
  };
  for (const n of wf.nodes) if (!visit(n.id)) { issues.push({ nodeId: n.id, message: 'The ritual contains a cycle. Rituals must flow in one direction.', severity: 'error' }); break; }
  return issues;
}
