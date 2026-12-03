// Captures documentation screenshots. Run with: SEANCE_SCREENSHOTS=1 npx playwright test screenshots
import { cpSync, mkdirSync, mkdtempSync } from 'node:fs';
import { join } from 'node:path';
import { _electron as electron, expect, test } from '@playwright/test';
import { mockOpenAI } from '../support/mocks';

test.skip(!process.env.SEANCE_SCREENSHOTS, 'screenshots only on demand');

test('capture screens', async () => {
  const root = join(process.cwd(), 'node_modules', '.cache', 'seance-shots');
  mkdirSync(root, { recursive: true });
  const userData = mkdtempSync(join(root, 'data-'));
  const project = mkdtempSync(join(root, 'proj-'));
  cpSync(join(process.cwd(), 'examples', 'programming-workspace'), project, { recursive: true });
  const out = join(process.cwd(), 'docs', 'screenshots');
  mkdirSync(out, { recursive: true });
  const server = await mockOpenAI(() => 'The cache is a **least-recently-used** map [[src/cache.ts:1-30]]. `get` moves a key to the most recent position, and `set` evicts the oldest entry when full [[src/cache.ts:12-28]].\n\n```mermaid\nflowchart LR\n  A[server.ts] --> B[cache.ts]\n  A --> C[store.ts]\n```');
  const app = await electron.launch({ executablePath: require('electron') as unknown as string, args: ['.'], env: { ...process.env, SEANCE_USER_DATA: userData } });
  const page = await app.firstWindow();
  await page.setViewportSize({ width: 1440, height: 900 }).catch(() => undefined);
  const skip = page.getByText('Click or press any key to skip');
  if (await skip.isVisible({ timeout: 4000 }).catch(() => false)) await skip.click();
  await page.getByRole('button', { name: 'Continue without a model' }).click();
  const inv = (c: string, i?: unknown) => page.evaluate(async ([cc, ii]) => { const r = await window.seance.invoke(cc as never, ii as never); if (!r.ok) throw new Error(r.error.message); return r.data as { id: string }; }, [c, i] as const);
  await inv('providers.save', { type: 'lmstudio', name: 'Local model (demo mock)', baseUrl: `${server.url}/v1`, defaultModel: 'mock-model', embeddingModel: null, contextWindow: 16000, maxOutputTokens: 800, temperature: 0.3, timeoutMs: 30000, capabilities: { streaming: true, toolCalling: false, structuredOutput: true, multimodal: false, embeddings: false }, maxConcurrency: 1, requestsPerMinute: null, tokensPerMinute: null, retry: { maxRetries: 0, baseDelayMs: 200 }, fallbackProviderId: null, paid: false, pricing: null, budget: { dailyUsd: null, monthlyUsd: null, dailyTokens: null }, enabled: true });
  await inv('ws.create', { name: 'Example: tiny key-value server', type: 'code', rootPath: project });
  await page.evaluate(() => location.reload());
  await page.waitForTimeout(1500);
  await page.screenshot({ path: join(out, 'threshold.png') });
  await page.getByRole('button', { name: /^Example: tiny/ }).click();
  await expect(page.getByRole('button', { name: /cache\.ts/ }).first()).toBeVisible({ timeout: 30000 });
  await page.getByRole('button', { name: /cache\.ts/ }).first().click();
  await page.waitForTimeout(1200);
  await page.getByPlaceholder('Ask a question…').fill('How does the cache evict entries?');
  await page.getByRole('button', { name: 'Summon', exact: true }).click();
  await page.waitForTimeout(3500);
  await page.screenshot({ path: join(out, 'crypt.png') });
  await page.getByRole('button', { name: 'Ritual Chamber' }).click();
  await page.waitForTimeout(1500);
  await page.screenshot({ path: join(out, 'ritual-chamber.png') });
  await page.getByRole('button', { name: 'Soul Map' }).click();
  await page.waitForTimeout(2500);
  await page.screenshot({ path: join(out, 'soul-map.png') });
  await page.getByRole('button', { name: 'The Coven' }).click();
  await page.waitForTimeout(1000);
  await page.screenshot({ path: join(out, 'coven.png') });
  await app.close();
  await server.close();
});
