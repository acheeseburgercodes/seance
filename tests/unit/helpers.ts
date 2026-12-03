import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import type { Cipher } from '../../src/main/security/vault';
import { createServices, type Services } from '../../src/main/services';

export const testCipher: Cipher = {
  scheme: 'test',
  available: () => true,
  encrypt: (p) => Buffer.from(`enc:${Buffer.from(p).toString('base64')}`),
  decrypt: (c) => Buffer.from(c.toString().slice(4), 'base64').toString(),
};

export function tempDir(prefix = 'seance-test-'): string {
  const base = process.env.SEANCE_TEST_TMP ?? join(tmpdir(), 'seance-tests');
  mkdirSync(base, { recursive: true });
  return mkdtempSync(join(base, prefix));
}

export function writeTree(root: string, files: Record<string, string | Buffer>): void {
  for (const [rel, content] of Object.entries(files)) {
    const p = join(root, rel);
    mkdirSync(dirname(p), { recursive: true });
    writeFileSync(p, content);
  }
}

export function makeServices(): { s: Services; events: Array<{ event: string; payload: unknown }> } {
  const events: Array<{ event: string; payload: unknown }> = [];
  const s = createServices(tempDir('data-'), testCipher, (event, payload) => events.push({ event, payload }));
  return { s, events };
}

export async function waitFor<T>(fn: () => T | undefined | null | false, timeoutMs = 15000, stepMs = 25): Promise<T> {
  const t0 = Date.now();
  while (Date.now() - t0 < timeoutMs) {
    const v = fn();
    if (v) return v;
    await new Promise((r) => setTimeout(r, stepMs));
  }
  throw new Error('waitFor timed out');
}

export { mockOpenAI, mockServer, type MockServer } from '../support/mocks';

export const SAMPLE_PROJECT: Record<string, string> = {
  'README.md': '# Sample\n\nA sample project.\n\n## Authentication\n\nUsers log in through `loginUser` in src/auth.ts.\n',
  'src/auth.ts': "import { hashPassword } from './crypto';\nimport { db } from './db';\n\nexport async function loginUser(name: string, password: string) {\n  const user = await db.find(name);\n  if (!user) return null;\n  return user.hash === hashPassword(password) ? user : null;\n}\n\nexport class Session {\n  constructor(public readonly userId: string) {}\n  isValid(): boolean { return true; }\n}\n",
  'src/crypto.ts': "import { createHash } from 'node:crypto';\n\nexport function hashPassword(p: string): string {\n  return createHash('sha256').update(p).digest('hex');\n}\n",
  'src/db.ts': "export const db = {\n  async find(name: string) { return { name, hash: '' }; },\n};\n",
  'src/orphan.ts': 'export const unusedThing = 42;\n',
  'tools/report.py': 'import os\nfrom .helpers import fmt\n\ndef build_report(rows):\n    """Builds the report."""\n    return [fmt(r) for r in rows]\n\nclass Reporter:\n    def run(self):\n        return build_report([])\n',
  'tools/helpers.py': 'def fmt(x):\n    return str(x)\n',
  'tools/__init__.py': '',
  '.env': 'OPENAI_API_KEY=sk-should-never-be-indexed-1234567890',
  'node_modules/lib/index.js': 'module.exports = 1;',
  'secrets/id_rsa': '-----BEGIN OPENSSH PRIVATE KEY-----\nabc\n-----END OPENSSH PRIVATE KEY-----',
};
