# Design: Security and Privacy

## Components

| Module | Role |
|---|---|
| `src/main/security/pathGuard.ts` | `resolveInside` (single gate for file access), `isWithin`, `toRel`, `isSymlink` |
| `src/main/security/sensitive.ts` | `DEFAULT_IGNORED_DIRS`, sensitive name patterns, binary/macro extensions, `redactSecrets` |
| `src/main/security/vault.ts` | `Vault` over a `Cipher`; `electronCipher()` uses `safeStorage` |
| `src/main/security/disclosure.ts` | `DisclosureLog` (privacy ledger) |
| `src/main/index.ts` | CSP header, request filter, permission handlers, navigation/window/webview guards, `isTrustedSender` |
| `src/main/ipc/handlers.ts` | Sender check, channel allowlist, zod validation, sensitive-path refusal in `readFileContent` |
| `src/preload/index.ts` | Minimal bridge, fixed event list |
| `src/main/intelligence/mcp/toolServer.ts` | Loopback-only MCP, bearer token, Origin/Host checks, workspace grants |
| `src/main/intelligence/runtimes/native.ts` | `SAFETY_PREAMBLE` (untrusted data, read-only, cite only what was shown) |
| `src/renderer/components/Markdown.tsx` | DOMPurify on all model HTML and Mermaid SVG |
| `src/renderer/pages/Settings.tsx` | Privacy section listing disclosures |

## Trust boundaries

```
Renderer (sandboxed, CSP, no network) ──IPC (zod)──► Main
Main ──HTTP──► model providers / Hermes / external runtime   (redacted, disclosed, Essence-gated)
Hermes ──MCP (127.0.0.1, bearer, grant)──► Main tool server  (read-only tools, disclosed)
Main ──fs──► workspace root only (resolveInside + sensitive filter)
```

## Key decisions

- **One path gate.** Every read goes through `resolveInside`, which resolves the real path of the root and
  of the target and compares case-insensitively (Windows).
- **Deny by default** for permissions, navigation, windows and network from the renderer.
- **Redaction is best effort** and documented as such; exclusion of sensitive files is the primary control.
- **Local includes private LAN** (`isLocalUrl`), which matters for the disclosure `local` flag and
  Earthbound mode.
- **Hermes's own tools are outside this boundary.** SÉANCE governs only the MCP tools it serves; Hermes's
  built-in tools follow Hermes's configuration.
- **`confirmCloudSend`** exists in settings (default true) but no code reads it yet.
