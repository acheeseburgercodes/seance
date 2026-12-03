# Tasks: Testing and Distribution

## Implemented

- [x] Vitest inside Electron's Node: `scripts/run-tests.mjs`, `vitest.config.ts`.
- [x] Unit/contract suites: `tests/unit/security.test.ts`, `tests/unit/indexing.test.ts`,
  `tests/unit/orchestration.test.ts`, `tests/unit/hermes.test.ts`.
- [x] Property-based tests with fast-check (path guard, FTS, plan cycles).
- [x] Playwright e2e on the real Electron app: `tests/e2e/app.spec.ts`.
- [x] On-demand screenshots: `tests/e2e/screenshots.spec.ts` → `docs/screenshots/*.png`.
- [x] Typecheck script for node and web configs (`package.json` `typecheck`).
- [x] Windows CI pipeline with build, tests, packaging and artifact upload (`.github/workflows/ci.yml`).
- [x] NSIS installer config with bundled examples (`electron-builder.yml`).

## Remaining

- [ ] Upgrade Electron from 33.2.1 (end of life). Update `package.json`, the CI `--target`, and re-run the
  native-module checks (`better-sqlite3` prebuild, `scripts/probe-native.cjs`).
- [ ] Configure Windows code signing (`CSC_LINK`, `CSC_KEY_PASSWORD` as CI secrets).
- [ ] Add `D:\seance\assets` with the app icon referenced by `buildResources: assets`.
- [ ] Remove or implement the `postinstall-check` script (`scripts/postinstall-check.mjs` is missing).
- [ ] Live Hermes test: document the manual procedure in `docs/hermes.md` (referenced by
  `tests/unit/hermes.test.ts` but absent) and run it once against a real `hermes gateway`.
- [ ] Coverage reporting (`vitest --coverage`) and a minimum threshold in CI.
- [ ] Tests for untested areas listed in specs 03–13 (Anthropic/Gemini adapters, external runtime,
  academic service, graph ghosts, vault, IPC dispatcher).
- [ ] Auto-update channel is not configured (no `publish` provider); decide whether to add one.
- [ ] Installer smoke test on a clean Windows VM (install, first run, uninstall leaves user data intact).
