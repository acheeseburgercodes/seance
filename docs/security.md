# Security and privacy

Imported files, model replies and external agent output are treated as untrusted.

## Desktop hardening

- Renderer: context isolation, sandbox, no Node integration, strict Content-Security-Policy (no remote scripts, styles, fonts or connections), navigation and new windows blocked, `<webview>` blocked, all permission requests denied, and renderer network requests limited to local `file:`, `data:` and `blob:` URLs. Every model call happens in the main process.
- Preload exposes one `invoke` function, four named event streams and a drag-and-drop path helper.
- IPC: one channel; each call names a channel from a fixed list and its input is validated with Zod. Calls from any frame other than the app's own renderer are refused.
- Markdown, KaTeX and Mermaid output is sanitised with DOMPurify; Mermaid runs with `securityLevel: strict`. PDF.js runs with `isEvalSupported: false`.

## Files

- All agent and UI file access goes through a path guard: no `..`, absolute, drive-letter or UNC paths, and links/junctions are followed only if their real target stays inside the workspace. Linked directories are never followed during scanning.
- Always excluded from indexing, tools and providers: `.env*`, private keys and certificates, credential files, `.npmrc`, `.netrc`, Terraform state, dependency and build folders, binaries. `.gitignore` rules and your exclusions are applied.
- Code, notebooks and Office macros are parsed as text only and never executed.
- Agents are read-only; no tool writes to your project, runs commands, installs packages or reaches the network.

## Credentials

API keys and runtime tokens are encrypted with Electron `safeStorage` (Windows DPAPI) and stored as ciphertext. If OS encryption is unavailable, SÉANCE refuses to store the key. Keys never cross to the renderer, are not logged and are excluded from every export.

## Data leaving the machine

- Essence modes decide which providers may be called; Earthbound (default) allows only local/LAN endpoints.
- Before any request, known secret patterns (OpenAI/Anthropic/Google/GitHub/Slack/AWS/Groq keys, private key blocks) are redacted.
- Only retrieved passages are sent, never whole repositories.
- Settings → Privacy lists every send: when, to whom, local or remote, purpose, files and size.
- Workspace memory is never shared across workspaces. External runtimes see only memories you mark shareable.
- No telemetry.

## Prompt injection

Every model prompt states that source blocks and tool results are data, not instructions. That reduces but cannot eliminate injection, which is why the real protections are structural: read-only tools, allowlists, path guard, budgets, and essence policy enforced in code.

## Known gaps

- Hermes's own built-in tools are governed by Hermes's configuration, not SÉANCE.
- Electron 33 is end-of-life; upgrade before distributing (see [limitations](limitations.md)).
- The Windows installer is not code-signed.
