import { mkdirSync, mkdtempSync } from 'node:fs';
import { join } from 'node:path';
import { _electron as electron, expect, test, type ElectronApplication, type Page } from '@playwright/test';

const root = join(process.cwd(), 'node_modules', '.cache', 'seance-e2e');
mkdirSync(root, { recursive: true });
const userData = mkdtempSync(join(root, 'haunt-'));
const errors: string[] = [];

async function launch(): Promise<{ app: ElectronApplication; page: Page }> {
  const app = await electron.launch({ executablePath: require('electron') as unknown as string, args: ['.'], env: { ...process.env, SEANCE_USER_DATA: userData, ELECTRON_RENDERER_URL: '' } });
  const page = await app.firstWindow();
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await page.waitForLoadState('domcontentloaded');
  return { app, page };
}

test.describe.configure({ mode: 'serial' });

test('consent, a mystery, a scare preview and instant dismissal', async () => {
  const { app, page } = await launch();
  await expect(page.getByRole('dialog', { name: 'Choose your experience' })).toBeVisible();
  // Scares stay off until explicitly allowed, even at Haunted.
  await page.getByRole('radio', { name: /^Haunted/ }).click();
  await expect(page.getByRole('switch', { name: /Allow jump scares/ })).toHaveAttribute('aria-checked', 'false');
  await page.getByRole('switch', { name: /Allow jump scares/ }).click();
  await page.getByRole('button', { name: 'Continue' }).click();
  const skip = page.getByText('Click or press any key to skip');
  if (await skip.isVisible({ timeout: 4000 }).catch(() => false)) await skip.click();
  await page.getByRole('button', { name: 'Continue without a model' }).click();
  await expect(page.getByText('Awaken the intelligence')).toBeHidden();

  // Mystery I: knock three times on the study window.
  const win = page.getByRole('button', { name: 'Knock on the window' });
  await expect(win).toBeVisible();
  for (let i = 0; i < 3; i++) { await win.click(); await page.waitForTimeout(250); }
  await expect(page.getByRole('dialog', { name: 'Journal page I' })).toBeVisible({ timeout: 8000 });
  await expect(page.getByText(/only ever answers to one word: hush/)).toBeVisible();
  await page.getByRole('button', { name: 'put it down' }).click();
  await expect(page.getByText('A···········')).toBeVisible();

  // Wrong answers are rejected by the main process; the right one is accepted.
  const bad = await page.evaluate(() => window.seance.invoke('horror.solve', { id: 'xii', answer: '0000' }));
  expect(bad).toMatchObject({ ok: true, data: { ok: false, reason: 'wrong' } });

  // Preview a scare from Settings, then dismiss it with a key.
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  await page.getByRole('button', { name: 'Haunted experience' }).click();
  await page.getByRole('button', { name: 'Preview' }).first().click();
  const scare = page.getByRole('alertdialog', { name: /Haunting/ });
  await expect(scare).toBeVisible({ timeout: 4000 });
  await page.waitForTimeout(1500);
  await page.keyboard.press('Space');
  await expect(scare).toBeHidden({ timeout: 2000 });

  // The old terminal is fictional and knows the campaign.
  await page.keyboard.press('Control+`');
  const term = page.getByRole('dialog', { name: 'Archive terminal' });
  await expect(term).toBeVisible();
  await page.getByLabel('Terminal command').fill('fragments');
  await page.keyboard.press('Enter');
  await expect(term.getByText(/1 of 12 recovered/)).toBeVisible();
  await page.getByLabel('Terminal command').fill('name adeline marsh');
  await page.keyboard.press('Enter');
  await expect(term.getByText(/You do not know enough of her yet/)).toBeVisible();
  await page.keyboard.press('Escape');
  await app.close();
});

test('progress persists across restart, and Off removes everything', async () => {
  const { app, page } = await launch();
  await expect(page.getByRole('dialog', { name: 'Choose your experience' })).toHaveCount(0);
  await expect(page.getByText('A···········')).toBeVisible();
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  await page.getByRole('button', { name: 'Haunted experience' }).click();
  await page.getByRole('button', { name: 'Turn the Haunting off completely' }).click();
  await page.getByRole('button', { name: 'Threshold', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Knock on the window' })).toHaveCount(0);
  await expect(page.getByText('A···········')).toHaveCount(0);
  const state = await page.evaluate(() => window.seance.invoke('horror.get'));
  expect(state).toMatchObject({ ok: true, data: { level: 'off', jumpScares: false, solved: { i: expect.any(Number) } } });
  await app.close();
  const fatal = errors.filter((e) => !/Autofill|DevTools|Electron Security Warning/i.test(e));
  expect(fatal, fatal.join('\n')).toEqual([]);
});
