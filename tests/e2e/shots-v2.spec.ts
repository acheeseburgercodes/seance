// Visual review captures for the v2 design and the Haunting. Run: SEANCE_SHOTS=1 npx playwright test shots-v2
import { cpSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { _electron as electron, expect, test } from '@playwright/test';
import { mockOpenAI } from '../support/mocks';

test.skip(!process.env.SEANCE_SHOTS, 'screenshots only on demand');
test.setTimeout(10 * 60_000);

const ANSWERS: Record<string, string> = { i: 'knock knock knock', ii: 'snuffed', iii: 'hush', iv: 'faceless', v: 'reflection', vi: 'a-m', vii: 'footsteps', viii: '1:13', ix: '4', x: 'developed', xi: '13.13', xii: '1913' };

test('capture', async () => {
  const base = join(process.cwd(), 'node_modules', '.cache', 'seance-shots2');
  rmSync(base, { recursive: true, force: true });
  mkdirSync(base, { recursive: true });
  const userData = mkdtempSync(join(base, 'data-'));
  const project = join(base, 'kv-lite');
  cpSync(join(process.cwd(), 'examples', 'programming-workspace'), project, { recursive: true });
  const out = join(process.cwd(), 'docs', 'screenshots');
  mkdirSync(out, { recursive: true });
  const server = await mockOpenAI(() => 'The cache is a **least-recently-used** map [[src/cache.ts:1-30]]. `get` moves a key to the most recent position, and `set` evicts the oldest entry when full [[src/cache.ts:12-28]].');
  const app = await electron.launch({ executablePath: require('electron') as unknown as string, args: ['.'], env: { ...process.env, SEANCE_USER_DATA: userData } });
  const page = await app.firstWindow();
  await page.setViewportSize({ width: 1440, height: 900 }).catch(() => undefined);
  const shot = async (name: string, wait = 900) => { await page.waitForTimeout(wait); await page.screenshot({ path: join(out, `${name}.png`) }); };
  const inv = (c: string, i?: unknown) => page.evaluate(async ([cc, ii]) => { const r = await window.seance.invoke(cc as never, ii as never); if (!r.ok) throw new Error(r.error.message); return r.data as { id: string }; }, [c, i] as const);
  const nav = async (label: string) => { await page.getByRole('navigation', { name: 'Main navigation' }).getByRole('button', { name: label, exact: true }).click(); await page.mouse.move(1300, 200); await page.waitForTimeout(800); };

  await page.getByRole('radio', { name: /^Haunted/ }).click();
  await shot('v2-consent', 400);
  await page.getByRole('switch', { name: /Allow jump scares/ }).click();
  await page.getByRole('button', { name: 'Continue' }).click();
  const skip = page.getByText('Click or press any key to skip');
  if (await skip.isVisible({ timeout: 3000 }).catch(() => false)) await skip.click();
  await page.getByRole('button', { name: 'Continue without a model' }).click();
  await inv('providers.save', { type: 'lmstudio', name: 'Local model', baseUrl: `${server.url}/v1`, defaultModel: 'qwen2.5:3b', embeddingModel: null, contextWindow: 16000, maxOutputTokens: 800, temperature: 0.3, timeoutMs: 30000, capabilities: { streaming: true, toolCalling: false, structuredOutput: true, multimodal: false, embeddings: false }, maxConcurrency: 1, requestsPerMinute: null, tokensPerMinute: null, retry: { maxRetries: 0, baseDelayMs: 200 }, fallbackProviderId: null, paid: false, pricing: null, budget: { dailyUsd: null, monthlyUsd: null, dailyTokens: null }, enabled: true });
  await inv('ws.create', { name: 'kv-lite', type: 'code', rootPath: project });
  for (const id of ['i', 'ii', 'iii', 'iv', 'v']) await inv('horror.solve', { id, answer: ANSWERS[id] });
  await page.evaluate(() => location.reload());
  await page.waitForTimeout(2000);
  await shot('v2-threshold', 1500);
  for (let i = 0; i < 3; i++) { await page.getByRole('button', { name: 'Knock on the window' }).click(); await page.waitForTimeout(200); }
  await shot('v2-study-watcher', 1800);

  await page.getByRole('button', { name: /^kv-lite/ }).click();
  await page.getByRole('button', { name: /cache\.ts/ }).first().click({ timeout: 30000 });
  await page.getByPlaceholder('Ask a question…').fill('How does the cache evict entries?');
  await page.getByRole('button', { name: 'Summon', exact: true }).click();
  await shot('v2-crypt', 3500);
  await nav('Ritual Chamber');
  await shot('v2-ritual');
  await nav('The Coven');
  await shot('v2-coven');
  await nav('Soul Map');
  await shot('v2-soulmap', 2000);
  await nav('Gateway');
  await shot('v2-gateway');
  await nav('Settings');
  await page.getByRole('button', { name: 'Haunted experience' }).click();
  await shot('v2-settings-haunted');

  // Each scare, captured at its peak.
  const peaks: Array<[string, number]> = [['knock', 4900], ['reflection', 5600], ['reflection', 7400], ['static', 4300], ['corridor', 8300], ['corridor', 9650]];
  let n = 0;
  for (const [id, at] of peaks) {
    await page.evaluate((s) => { (window as unknown as { __horror?: unknown }).__horror = s; }, id);
    await page.getByRole('button', { name: 'Preview' }).nth(['knock', 'reflection', 'static', 'corridor'].indexOf(id)).click();
    await expect(page.getByRole('alertdialog')).toBeVisible({ timeout: 4000 });
    await page.waitForTimeout(at);
    await page.screenshot({ path: join(out, `v2-scare-${++n}-${id}.png`) });
    await page.keyboard.press('Escape');
    await expect(page.getByRole('alertdialog')).toBeHidden();
    await page.waitForTimeout(400);
  }

  await page.keyboard.press('Control+`');
  await page.getByLabel('Terminal command').fill('look');
  await page.keyboard.press('Enter');
  await page.getByLabel('Terminal command').fill('fragments');
  await page.keyboard.press('Enter');
  await shot('v2-terminal', 600);
  await page.keyboard.press('Escape');

  for (const id of Object.keys(ANSWERS)) await inv('horror.solve', { id, answer: ANSWERS[id] });
  await inv('horror.solve', { id: 'xiii', answer: 'adeline marsh' });
  await page.evaluate(() => location.reload());
  await page.waitForTimeout(1500);
  await page.keyboard.press('Control+`');
  await page.getByLabel('Terminal command').fill('open xiii');
  await page.keyboard.press('Enter');
  await page.waitForTimeout(1500);
  await page.getByRole('button', { name: 'Read the catalogue' }).click();
  for (let i = 0; i < 4; i++) { await page.waitForTimeout(900); await page.getByRole('button', { name: 'Turn the page' }).click(); }
  await shot('v2-room13', 5500);
  await app.close();
  await server.close();
});
