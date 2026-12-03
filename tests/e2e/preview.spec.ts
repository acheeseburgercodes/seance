// Full walkthrough against a REAL local model (Ollama). Run: SEANCE_PREVIEW=1 npx playwright test preview
// Screenshots go to docs/preview/, a step log to docs/preview/log.txt. Sections continue after failures.
import { appendFileSync, cpSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { _electron as electron, expect, test, type Page } from '@playwright/test';

test.skip(!process.env.SEANCE_PREVIEW, 'preview only on demand');
test.setTimeout(40 * 60_000);

const cwd = process.cwd();
const base = join(cwd, 'node_modules', '.cache', 'seance-preview');
const userData = join(base, 'data');
const out = join(cwd, 'docs', 'preview');
const log = join(out, 'log.txt');

test('preview every screen with a real Ollama model', async () => {
  rmSync(base, { recursive: true, force: true });
  rmSync(out, { recursive: true, force: true });
  mkdirSync(out, { recursive: true });
  const code = join(base, 'kv-lite');
  const academic = join(base, 'fourier');
  cpSync(join(cwd, 'examples', 'programming-workspace'), code, { recursive: true });
  cpSync(join(cwd, 'examples', 'academic-workspace'), academic, { recursive: true });
  writeFileSync(log, '');
  const note = (s: string) => { appendFileSync(log, `${new Date().toISOString().slice(11, 19)} ${s}\n`); };
  let n = 0;
  const app = await electron.launch({ executablePath: require('electron') as unknown as string, args: ['.'], env: { ...process.env, SEANCE_USER_DATA: userData } });
  const page = await app.firstWindow();
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const shot = async (name: string) => { await page.waitForTimeout(600); await page.screenshot({ path: join(out, `${String(++n).padStart(2, '0')}-${name}.png`) }); note(`shot ${name}`); };
  const section = async (name: string, fn: () => Promise<void>) => {
    const t0 = Date.now();
    try { await fn(); note(`OK   ${name} (${((Date.now() - t0) / 1000).toFixed(0)}s)`); }
    catch (e) { note(`FAIL ${name}: ${(e as Error).message.split('\n')[0]}`); await shot(`${name}-failure`).catch(() => undefined); }
  };
  // Pages cross-fade; wait for the outgoing page to unmount before typing into the new one.
  const nav = async (label: string) => {
    await page.getByRole('navigation', { name: 'Main navigation' }).getByRole('button', { name: label, exact: true }).click();
    await page.mouse.move(900, 500);
    await page.waitForTimeout(700);
  };
  const waitAnswer = async (p: Page, count: number) => expect(p.getByTitle('Save to the Grimoire')).toHaveCount(count, { timeout: 6 * 60_000 });

  await section('startup', async () => {
    await page.waitForTimeout(2600);
    await shot('startup-cinematic');
    const skip = page.getByText('Click or press any key to skip');
    if (await skip.isVisible().catch(() => false)) await skip.click();
  });

  await section('onboarding-ollama', async () => {
    await expect(page.getByText('Awaken the intelligence')).toBeVisible();
    await expect(page.getByText('qwen2.5:3b').first()).toBeVisible({ timeout: 20000 });
    await shot('onboarding-ollama-detected');
    await page.getByRole('button', { name: 'Use this' }).first().click();
    await expect(page.getByText(/Connected Ollama/)).toBeVisible({ timeout: 30000 });
  });

  const inv = (c: string, i?: unknown) => page.evaluate(async ([cc, ii]) => { const r = await window.seance.invoke(cc as never, ii as never); if (!r.ok) throw new Error(r.error.message); return r.data as { id: string }; }, [c, i] as const);
  let codeWs = '';
  await section('workspaces', async () => {
    // Folder/file pickers are native dialogs; create workspaces through the same IPC calls they trigger.
    codeWs = (await inv('ws.create', { name: 'kv-lite (demo project)', type: 'code', rootPath: code })).id;
    const ac = (await inv('ws.create', { name: 'Signals: Fourier series', type: 'academic', rootPath: null, topic: 'Fourier series' })).id;
    await inv('ws.importFiles', { workspaceId: ac, paths: ['fourier-series-notes.md', 'problem-sheet-3.md', 'square-wave-samples.csv'].map((f) => join(academic, f)) });
    await page.evaluate(() => location.reload());
    await page.waitForTimeout(2500);
    await shot('threshold');
  });

  await section('crypt-possession', async () => {
    await page.getByRole('button', { name: /^kv-lite/ }).click();
    await page.getByRole('button', { name: /cache\.ts/ }).first().click({ timeout: 30000 });
    await expect(page.locator('.monaco-editor').first()).toBeVisible();
    const lines = page.locator('.monaco-editor .view-lines .view-line');
    await lines.nth(11).click();
    await lines.nth(17).click({ modifiers: ['Shift'] });
    await expect(page.getByRole('button', { name: 'Line by line' })).toBeVisible();
    await shot('crypt-selection-actions');
    await page.getByRole('button', { name: 'Explain', exact: true }).click();
    await page.waitForTimeout(4000);
    await shot('crypt-explaining-live');
    await waitAnswer(page, 1);
    await shot('crypt-explanation');
  });

  await section('crypt-dependencies', async () => {
    await page.getByRole('button', { name: /store\.ts/ }).first().click();
    await page.getByRole('button', { name: 'Dependencies' }).click();
    await shot('crypt-dependencies');
  });

  await section('save-to-grimoire', async () => {
    await page.getByTitle('Save to the Grimoire').first().click();
    await expect(page.getByText('Inscribed in the Grimoire.')).toBeVisible();
  });

  await section('ritual-architecture', async () => {
    await nav('Ritual Chamber');
    await page.getByRole('button', { name: 'New', exact: true }).click();
    await page.getByPlaceholder('Ask a question…').fill('Explain the complete architecture of this project');
    await page.getByRole('button', { name: 'Summon', exact: true }).click();
    await page.waitForTimeout(6000);
    await shot('ritual-chamber-live');
    await expect(page.getByText('Synthesised answer')).toBeVisible({ timeout: 10 * 60_000 });
    await shot('ritual-chamber-complete');
    await page.getByRole('tab', { name: 'Timeline' }).click();
    await shot('ritual-timeline');
  });

  await section('ritual-builder', async () => {
    await page.getByRole('tab', { name: 'Ritual Builder' }).click();
    await page.getByRole('button', { name: 'New ritual', exact: true }).click();
    await page.getByRole('button', { name: 'Validate' }).click();
    await shot('ritual-builder');
    await page.getByRole('button', { name: 'Save', exact: true }).click();
  });

  await section('soul-map', async () => {
    await nav('Soul Map');
    await page.waitForTimeout(2500);
    await shot('soul-map');
    await page.getByRole('button', { name: 'Ghost Files' }).click();
    await page.waitForTimeout(800);
    await shot('ghost-files');
  });

  await section('grimoire', async () => {
    await nav('Grimoire');
    await page.locator('aside li button').first().click();
    await shot('grimoire');
  });

  await section('academic-concept-map', async () => {
    await page.getByLabel('Workspace').selectOption({ label: 'Signals: Fourier series' });
    await expect(page.getByText('The Athenaeum')).toBeVisible();
    await page.getByTitle('Generate a concept map').click();
    await expect(page.getByText('The learning map is drawn.')).toBeVisible({ timeout: 8 * 60_000 });
    await page.waitForTimeout(1000);
    await shot('athenaeum-concept-map');
  });

  await section('athenaeum-teach', async () => {
    await page.locator('aside').getByRole('button').filter({ hasText: /Fourier|Coefficient|Periodic|Orthogonal/i }).first().click();
    await page.getByRole('button', { name: 'Teach me' }).click();
    await waitAnswer(page, 1);
    await shot('athenaeum-lesson');
  });

  await section('maths', async () => {
    await page.getByRole('tab', { name: /Maths/ }).click();
    await page.getByRole('button', { name: 'Evaluate' }).click();
    await page.locator('input.font-mono').fill('2 * pi / 0.002 Hz');
    await page.getByRole('button', { name: 'Evaluate' }).click();
    await shot('maths-engine');
  });

  await section('trial', async () => {
    await nav('Trial of the Spirits');
    await page.getByLabel('Count').fill('3');
    await page.getByRole('button', { name: 'Begin the trial' }).click();
    await expect(page.getByText(/Question 1 of/)).toBeVisible({ timeout: 8 * 60_000 });
    await shot('trial-question');
    const opt = page.locator('button:has(span.font-mono)').first();
    if (await opt.isVisible().catch(() => false)) await opt.click();
    else await page.locator('textarea, input.font-mono').last().fill('The coefficients are found by integrating against sines and cosines over one period.');
    await page.getByRole('button', { name: 'Submit' }).click();
    await expect(page.getByText(/Reference answer/)).toBeVisible({ timeout: 4 * 60_000 });
    await shot('trial-graded');
  });

  await section('coven-forge', async () => {
    await nav('The Coven');
    await shot('coven');
    await nav('Summoning Forge');
    await page.getByRole('button', { name: 'Test', exact: true }).click().catch(() => undefined);
    await page.waitForTimeout(20000);
    await shot('summoning-forge');
  });

  await section('gateway', async () => {
    await nav('Gateway');
    await expect(page.getByText(/Connected in \d+ ms/)).toBeVisible({ timeout: 20000 });
    await shot('gateway-providers');
    await page.getByRole('tab', { name: 'Hermes' }).click();
    await shot('gateway-hermes');
    await page.getByRole('tab', { name: 'Usage' }).click();
    await shot('gateway-usage');
  });

  await section('settings-privacy', async () => {
    await nav('Settings');
    await page.getByRole('button', { name: 'Privacy' }).click();
    await shot('settings-privacy');
  });

  await section('resurrection', async () => {
    await page.getByLabel('Workspace').selectOption({ label: 'kv-lite (demo project)' });
    await nav('Resurrection');
    await shot('resurrection');
  });

  await section('palette', async () => {
    await page.keyboard.press('Control+K');
    await page.keyboard.type('summon');
    await shot('command-palette');
    await page.keyboard.press('Escape');
  });

  note(`renderer errors: ${errors.length ? errors.join(' | ') : 'none'}`);
  await app.close();
});
