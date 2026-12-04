import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { _electron as electron, expect, test, type ElectronApplication, type Page } from '@playwright/test';
import { mockOpenAI, type MockServer } from '../support/mocks';

const root = join(process.cwd(), 'node_modules', '.cache', 'seance-e2e');
mkdirSync(root, { recursive: true });
const userData = mkdtempSync(join(root, 'data-'));
const project = mkdtempSync(join(root, 'proj-'));
for (const [rel, text] of Object.entries({
  'README.md': '# Demo\n\nLogin is implemented in src/auth.ts.\n',
  'src/auth.ts': "import { hash } from './hash';\n\nexport function login(user: string, pw: string) {\n  return hash(pw) === user;\n}\n",
  'src/hash.ts': 'export function hash(s: string) {\n  return s.split("").reverse().join("");\n}\n',
  '.env': 'SECRET=never-index-me',
})) {
  mkdirSync(dirname(join(project, rel)), { recursive: true });
  writeFileSync(join(project, rel), text);
}

let server: MockServer;
const errors: string[] = [];

async function launch(): Promise<{ app: ElectronApplication; page: Page }> {
  const electronPath = require('electron') as unknown as string;
  const app = await electron.launch({ executablePath: electronPath, args: ['.'], cwd: process.cwd(), env: { ...process.env, SEANCE_USER_DATA: userData, ELECTRON_RENDERER_URL: '' } });
  const page = await app.firstWindow();
  const actual = await app.evaluate(({ app: a }) => a.getPath('userData'));
  if (actual.toLowerCase() !== userData.toLowerCase()) throw new Error(`App is not using the isolated data dir: ${actual}`);
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(e.message));
  await page.waitForLoadState('domcontentloaded');
  return { app, page };
}

const invoke = (page: Page, channel: string, input?: unknown) =>
  page.evaluate(async ([c, i]) => {
    const r = await window.seance.invoke(c as never, i as never);
    if (!r.ok) throw new Error(r.error.message);
    return r.data as unknown;
  }, [channel, input] as const);

test.describe.configure({ mode: 'serial' });
test.beforeAll(async () => {
  server = await mockOpenAI((b) => {
    const last = b.messages[b.messages.length - 1]!.content;
    return last.includes('auth.ts') ? 'The `login` function compares a hash [[src/auth.ts:3-5]] produced by `hash` [[src/hash.ts:1-3]].' : 'I can only speak from your sources.';
  });
});
test.afterAll(async () => { await server.close(); });

test('first run: onboarding, offline exploration, provider setup through the Gateway, grounded answer', async () => {
  const { app, page } = await launch();
  // First run asks about the Haunting before anything else; choose the plain workspace.
  await expect(page.getByRole('dialog', { name: 'Choose your experience' })).toBeVisible();
  await expect(page.getByRole('radio', { name: /^Off/ })).toHaveAttribute('aria-checked', 'true');
  await page.getByRole('button', { name: 'Continue' }).click();
  // The opening sequence plays once after that; skip it.
  const skip = page.getByText('Click or press any key to skip');
  if (await skip.isVisible({ timeout: 4000 }).catch(() => false)) await skip.click();
  await expect(skip).toBeHidden();
  await expect(page.getByText('Awaken the intelligence')).toBeVisible();
  await expect(page.getByText(/Ollama/).first()).toBeVisible();
  await page.getByRole('button', { name: 'Continue without a model' }).click();
  await expect(page.getByRole('heading', { name: 'What will you uncover tonight?' })).toBeVisible();
  // Off means off: no study, no reliquary.
  await expect(page.getByRole('button', { name: 'Knock on the window' })).toHaveCount(0);

  // The folder picker is a native dialog; create the workspace through the same IPC call it makes.
  const ws = (await invoke(page, 'ws.create', { name: 'Demo project', type: 'code', rootPath: project })) as { id: string };
  await invoke(page, 'settings.update', {});
  await page.evaluate(() => location.reload());
  await page.getByRole('button', { name: /^Demo project/ }).click();

  // Crypt: files appear once indexed; .env never does.
  await expect(page.getByRole('button', { name: /auth\.ts/ }).first()).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText('.env')).toHaveCount(0);
  await page.getByRole('button', { name: /auth\.ts/ }).first().click();
  await expect(page.locator('.monaco-editor').first()).toBeVisible();

  // Offline: the Wraith answers without any model.
  await page.getByLabel('Execution mode').selectOption('direct');
  await page.getByRole('button', { name: 'Wraith' }).click();
  await page.getByPlaceholder('Ask a question…').fill('find hash');
  await page.getByRole('button', { name: 'Summon', exact: true }).click();
  await expect(page.locator('.cite').first()).toBeVisible({ timeout: 20_000 });

  // Gateway: add an OpenAI-compatible local provider through the real form.
  await page.getByRole('button', { name: 'Gateway' }).click();
  await page.getByLabel('Add provider').selectOption('lmstudio');
  await page.getByLabel('Base URL').fill(`${server.url}/v1`);
  await page.getByLabel('Default model').fill('mock-model');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByText(/Connected in \d+ ms/)).toBeVisible({ timeout: 20_000 });

  // Guided séance: Wraith -> Oracle -> Sentinel, with verified citations.
  await page.getByRole('button', { name: 'Ritual Chamber' }).click();
  await page.getByPlaceholder('Ask a question…').fill('How does login work in auth.ts?');
  await page.getByRole('button', { name: 'Summon', exact: true }).click();
  await expect(page.getByText('Synthesised answer')).toBeVisible({ timeout: 30_000 });
  await expect(page.locator('.cite[data-status="verified"]').first()).toBeVisible();
  await page.getByRole('tab', { name: 'Timeline' }).click();
  await expect(page.getByText(/The Wraith ← retrieve_project_context ok/)).toBeVisible();
  await expect(page.getByText(/The Oracle used 100\+20 tokens/)).toBeVisible();

  // Privacy dashboard lists what was sent where.
  await page.getByRole('button', { name: 'Settings' }).click();
  await page.getByRole('button', { name: 'Privacy' }).click();
  await expect(page.getByText('this machine').first()).toBeVisible();

  expect(ws.id).toBeTruthy();
  await app.close();
});

test('restart restores the workspace, conversations and Grimoire', async () => {
  const { app, page } = await launch();
  await expect(page.getByRole('button', { name: /^Demo project/ })).toBeVisible();
  await page.getByRole('button', { name: /^Demo project/ }).click();
  await page.getByRole('button', { name: 'Resurrection' }).click();
  await expect(page.getByText(/Continue the conversation/)).toBeVisible();
  await page.getByRole('button', { name: 'Grimoire' }).click();
  await page.getByRole('tab', { name: 'Sessions' }).click();
  // Both questions continued one conversation, titled by its first question.
  await page.getByRole('button', { name: /find hash/ }).click();
  await expect(page.getByText(/How does login work/).first()).toBeVisible();
  await expect(page.locator('.cite[data-status="verified"]').first()).toBeVisible();
  await app.close();
  const fatal = errors.filter((e) => !/Autofill|DevTools|Electron Security Warning/i.test(e));
  expect(fatal, fatal.join('\n')).toEqual([]);
});
