# Tasks: Security and Privacy

## Implemented

- [x] Path guard rejects traversal, absolute, drive, UNC and NUL paths: `tests/unit/security.test.ts`
  ("path guard" cases).
- [x] Junction escaping the workspace rejected: `tests/unit/security.test.ts` ("rejects links whose
  target is outside the workspace"; skipped if junctions cannot be created).
- [x] Property test that no generated path resolves outside the root: `tests/unit/security.test.ts`.
- [x] Sensitive name detection and nested paths: `tests/unit/security.test.ts` ("sensitive data").
- [x] Secret redaction: `tests/unit/security.test.ts`.
- [x] Sensitive files never indexed or shown: `tests/unit/indexing.test.ts`, `tests/e2e/app.spec.ts`.
- [x] MCP server token, allowlist, grants and traversal refusal: `tests/unit/hermes.test.ts`.
- [x] Disclosure ledger records local provider sends with exactly the files used and no `.env`:
  `tests/unit/orchestration.test.ts`; privacy dashboard shown in `tests/e2e/app.spec.ts`.
- [x] Restricted maths engine blocks code-reaching functions: `tests/unit/security.test.ts`.
- [x] Hardened window, CSP, request filter, permission denial (`src/main/index.ts`); the e2e run passes
  with no console errors under this policy.

## Remaining

- [ ] `privacy.confirmCloudSend` (default true) is stored but never read. Implement a confirmation before
  the first cloud send per task, or remove the setting.
- [ ] Unit test for the `Vault`: refuses to store when the cipher is unavailable; `get` returns null on
  decrypt failure.
- [ ] Unit test for IPC `forbidden` on an untrusted sender frame.
- [ ] Unit test for MCP `Origin` and `Host` rejection and the 1 MB body limit.
- [ ] Decide whether Earthbound should treat private LAN hosts as local; document or tighten `isLocalUrl`.
- [ ] Windows code signing is not configured (`electron-builder.yml` comment: set `CSC_LINK` /
  `CSC_KEY_PASSWORD`); unsigned installers trigger SmartScreen warnings.
- [ ] Electron 33.2.1 is end of life and no longer receives security fixes; upgrade before release.
- [ ] Hermes's own built-in tools are governed by Hermes's config, not SÉANCE; surface this in the
  Gateway UI next to the Hermes runtime.
