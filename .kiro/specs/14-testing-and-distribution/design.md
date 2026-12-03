# Design: Testing and Distribution

## Test layout

| Path | Level | What it proves |
|---|---|---|
| `tests/unit/security.test.ts` | unit + property | Path guard, sensitive names, redaction, FTS sanitisation, maths sandbox |
| `tests/unit/indexing.test.ts` | integration | Scan/exclude, tree-sitter symbols, imports, search, Soul Map, staleness, document parsers |
| `tests/unit/orchestration.test.ts` | unit + integration | Routing, plan validation, citations, ritual validation, engine end to end on a mock local model, cache, budgets, Essence block, cancel |
| `tests/unit/hermes.test.ts` | contract | Hermes adapter against a mock of the documented API; SÉANCE MCP server auth, allowlist, grants, containment |
| `tests/unit/helpers.ts` | support | `makeServices`, `tempDir`, `writeTree`, `SAMPLE_PROJECT`, `waitFor`, `mockServer`, `mockOpenAI` |
| `tests/support/mocks.ts` | support | `mockOpenAI` for Playwright |
| `tests/e2e/app.spec.ts` | e2e (Playwright + Electron) | First run, offline Wraith, Gateway provider, grounded séance with verified citations, privacy dashboard, restart restore, no console errors |
| `tests/e2e/screenshots.spec.ts` | tooling | Screenshots on demand |

Runners: `scripts/run-tests.mjs` (Vitest in Electron Node), `vitest.config.ts` (`tests/unit/**/*.test.ts`,
forks pool, single fork), `playwright.config.ts` (`tests/e2e`, 120 s timeout, 1 worker).

## Build and packaging

- `electron.vite.config.ts` builds main, preload (`index.cjs`) and renderer into `out/`.
- `electron-builder.yml`: `appId app.seance.desktop`, NSIS x64, `npmRebuild: false`, `asarUnpack` for
  `better-sqlite3`, `web-tree-sitter`, `tree-sitter-wasms`; `extraResources: examples`.
- `.github/workflows/ci.yml`: Windows runner; installs the Electron binary with
  `node node_modules/electron/install.js` and the `better-sqlite3` prebuild with
  `prebuild-install --runtime electron --target 33.2.1`.

## Key decisions

- **Mocks over live services.** Every protocol test uses a local HTTP mock; no test needs a key or network.
- **Electron ABI for unit tests** avoids "module was compiled against a different Node.js version".
- **Serial e2e with an isolated profile** so the restart test can reuse the first test's data.
- **Windows first.** Only `--win --x64` targets are configured.
- **Unsigned builds.** Code signing is left to CI secrets that are not yet configured.
