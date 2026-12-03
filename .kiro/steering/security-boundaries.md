---
inclusion: always
---

# Security boundaries

Prompts are not security boundaries. These rules are enforced in code; keep them that way.

- **Renderer:** `contextIsolation`, `sandbox`, no `nodeIntegration`, strict CSP, no navigation or new windows, all permission requests denied, renderer network requests limited to `file:`/`data:`/`blob:`. The preload exposes only `invoke`, a fixed event list and `pathForFile`.
- **IPC:** every input is Zod-validated in `ipc/handlers.ts`; the sender frame URL must be the app's renderer. Add new channels to `src/shared/ipc.ts` only.
- **Files:** all reads go through `resolveInside()` (`security/pathGuard.ts`): no traversal, absolute, drive or UNC paths, no link escaping the root. Sensitive names (`security/sensitive.ts`) are never indexed, read or sent. Imported code, notebooks and macros are never executed.
- **Agents are read-only.** `ProjectTools` has no write-to-project, shell or network tool. `save_learning_note` writes only to the Grimoire and requires `memoryPolicy.write`.
- **Credentials:** only via `Vault` (safeStorage/DPAPI ciphertext). Never return keys over IPC, log them or include them in exports. Refuse to store if OS encryption is unavailable.
- **Outgoing data:** `redactSecrets()` on every provider/runtime payload; every send recorded by `DisclosureLog`. Essence mode is checked in `ProviderService.assertAllowed`; never fall back silently to a paid provider.
- **Hermes MCP server:** 127.0.0.1 only, bearer token, Origin header rejected, workspace reachable only while granted to a running step. Hermes's own built-in tools are outside SÉANCE's control; say so to users.
- **Maths:** only the restricted mathjs instance in `academic/math.ts`. Never `eval` model output.
