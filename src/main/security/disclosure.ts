import type { DisclosureRecord } from '@shared/types';
import type { DB } from '../database/db';
import { json } from '../database/db';

/** Privacy ledger: records which provider, runtime or MCP server received workspace content, and what. */
export class DisclosureLog {
  constructor(private readonly db: DB) {}

  record(d: Omit<DisclosureRecord, 'id' | 'ts'>): void {
    this.db
      .prepare('INSERT INTO disclosures (ts, workspace_id, recipient_type, recipient_id, recipient_name, local, summary, files, bytes) VALUES (?,?,?,?,?,?,?,?,?)')
      .run(Date.now(), d.workspaceId, d.recipientType, d.recipientId, d.recipientName, d.local ? 1 : 0, d.summary, JSON.stringify(d.files.slice(0, 200)), d.bytes);
  }

  list(workspaceId: string | null, limit: number): DisclosureRecord[] {
    const rows = (workspaceId
      ? this.db.prepare('SELECT * FROM disclosures WHERE workspace_id = ? ORDER BY ts DESC LIMIT ?').all(workspaceId, limit)
      : this.db.prepare('SELECT * FROM disclosures ORDER BY ts DESC LIMIT ?').all(limit)) as Array<{ id: number; ts: number; workspace_id: string | null; recipient_type: DisclosureRecord['recipientType']; recipient_id: string; recipient_name: string; local: number; summary: string; files: string; bytes: number }>;
    return rows.map((r) => ({ id: r.id, ts: r.ts, workspaceId: r.workspace_id, recipientType: r.recipient_type, recipientId: r.recipient_id, recipientName: r.recipient_name, local: !!r.local, summary: r.summary, files: json<string[]>(r.files, []), bytes: r.bytes }));
  }
}
