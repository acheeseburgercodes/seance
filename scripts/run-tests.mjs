// Runs Vitest inside Electron's Node runtime so native modules (better-sqlite3)
// use the same ABI as the packaged app. Output is piped because electron.exe is
// a GUI-subsystem binary on Windows and does not attach to the console.
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);
const electron = require('electron'); // resolves to the binary path
const vitest = join(dirname(require.resolve('vitest/package.json')), 'vitest.mjs');
const args = [vitest, 'run', ...process.argv.slice(2)];
const child = spawn(electron, args, {
  env: { ...process.env, ELECTRON_RUN_AS_NODE: '1', FORCE_COLOR: '0', SEANCE_TEST_TMP: join(process.cwd(), 'node_modules', '.cache', 'seance-test-tmp') },
  stdio: ['ignore', 'pipe', 'pipe'],
});
child.stdout.pipe(process.stdout);
child.stderr.pipe(process.stderr);
child.on('exit', (code) => process.exit(code ?? 1));
