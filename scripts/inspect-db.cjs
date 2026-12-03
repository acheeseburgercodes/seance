// Debug helper: summarises executions in a SÉANCE database. Usage: electron (as node) scripts/inspect-db.cjs <db>
const Database = require('better-sqlite3');
const db = new Database(process.argv[2], { readonly: true });
for (const e of db.prepare('SELECT id, mode, status, error, substr(answer,1,300) a, started_at, ended_at FROM executions ORDER BY started_at').all()) {
  console.log('\n==', e.id, e.mode, e.status, e.error ?? '', e.ended_at ? `${(e.ended_at - e.started_at) / 1000}s` : 'running');
  console.log('answer:', e.a);
  for (const ev of db.prepare("SELECT type, substr(payload,1,260) p FROM execution_events WHERE execution_id = ? AND type NOT IN ('step.delta') ORDER BY id").all(e.id)) console.log(' ', ev.type, ev.p);
}
console.log('\nusage:', db.prepare('SELECT provider_id, model, input_tokens, output_tokens, latency_ms, ok, error FROM usage').all());
