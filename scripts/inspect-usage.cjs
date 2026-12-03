// Debug helper: prints the usage ledger of a SÉANCE database. Usage: electron (as node) scripts/inspect-usage.cjs <db>
const Database = require('better-sqlite3');
const db = new Database(process.argv[2], { readonly: true });
for (const r of db.prepare('SELECT ts, agent_id, input_tokens, output_tokens, latency_ms, ok, error FROM usage ORDER BY ts').all()) {
  console.log(new Date(r.ts).toISOString().slice(11, 19), r.agent_id, r.input_tokens, r.output_tokens, `${r.latency_ms}ms`, r.ok ? 'ok' : `FAIL ${r.error}`);
}
