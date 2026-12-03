// Smoke test of the packaged app (release/win-unpacked). Run after `npm run dist`: SEANCE_PACKAGED=1 npx playwright test packaged
import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { _electron as electron, expect, test } from '@playwright/test';

const exe = join(process.cwd(), 'release', 'win-unpacked', 'SÉANCE.exe');
test.skip(!process.env.SEANCE_PACKAGED || !existsSync(exe), 'packaged smoke test only on demand');

test('packaged app indexes with SQLite FTS5 and tree-sitter', async () => {
  const root = join(process.cwd(), 'node_modules', '.cache', 'seance-packaged');
  mkdirSync(root, { recursive: true });
  const userData = mkdtempSync(join(root, 'data-'));
  const project = mkdtempSync(join(root, 'proj-'));
  writeFileSync(join(project, 'main.py'), 'def greet(name):\n    return f"hi {name}"\n\nclass Door:\n    def open(self):\n        return True\n');
  const app = await electron.launch({ executablePath: exe, env: { ...process.env, SEANCE_USER_DATA: userData } });
  const page = await app.firstWindow();
  const inv = (c: string, i?: unknown) => page.evaluate(async ([cc, ii]) => { const r = await window.seance.invoke(cc as never, ii as never); if (!r.ok) throw new Error(r.error.message); return r.data as unknown; }, [c, i] as const);
  const ws = (await inv('ws.create', { name: 'P', type: 'code', rootPath: project })) as { id: string };
  await expect.poll(async () => ((await inv('index.status', { workspaceId: ws.id })) as { state: string }).state, { timeout: 30000 }).toBe('done');
  const syms = (await inv('files.symbols', { workspaceId: ws.id })) as Array<{ name: string }>;
  expect(syms.map((s) => s.name).sort()).toEqual(['Door', 'greet', 'open']);
  const hits = (await inv('search.query', { workspaceId: ws.id, query: 'greet', limit: 5 })) as unknown[];
  expect(hits.length).toBeGreaterThan(0);
  await app.close();
});
