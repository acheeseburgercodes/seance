# Requirements: Security and Privacy

SÉANCE reads private code and coursework and talks to model providers. It must contain every file access to
the workspace, keep secrets out of indexes and prompts, store credentials with OS encryption, and show the
user exactly what was sent where.

## User stories

1. As a user, I want agents to be unable to read outside my workspace or touch my secrets.
2. As a user, I want API keys stored encrypted, never shown back in plain text.
3. As a user, I want a privacy ledger of every disclosure to a provider, runtime or MCP client.
4. As a user, I want the renderer unable to reach the network or Node directly.

## Acceptance criteria

### Path containment
- WHEN any tool or handler resolves a workspace path THE SYSTEM SHALL reject empty paths, paths over 1,024
  characters, NUL bytes, absolute paths, drive letters, UNC paths, `..` escapes and symlinks/junctions whose
  real target is outside the root.

### Sensitive data
- THE SYSTEM SHALL never index, read via tools, open in the viewer, or import files whose name matches the
  sensitive list (env files, `.npmrc`, `.pypirc`, `.netrc`, git credentials, SSH keys, key/cert stores,
  credentials/secrets files, service-account JSON, tfstate/tfvars).
- WHEN text is about to leave the process to a provider, Hermes or an external runtime THE SYSTEM SHALL
  redact OpenAI/Anthropic/Google/GitHub/Slack/AWS/Groq key patterns and PEM private keys.

### Credentials
- WHEN a credential is stored THE SYSTEM SHALL encrypt it with Electron `safeStorage` (DPAPI on Windows) and
  refuse to store it if OS encryption is unavailable.
- THE SYSTEM SHALL never send plaintext credentials over IPC; configs expose only `hasCredential`.

### Disclosure ledger
- WHEN workspace content is sent to a provider, runtime or via the MCP server THE SYSTEM SHALL record
  recipient type, id, name, whether it is local, purpose, file list (≤ 200) and byte count.

### Renderer isolation
- THE SYSTEM SHALL apply a CSP with `default-src 'self'`, `script-src 'self'`, `object-src 'none'`,
  `base-uri 'none'`, `form-action 'none'`, `frame-ancestors 'none'`.
- THE SYSTEM SHALL cancel every renderer request that is not `file:`, `data:`, `blob:`, `devtools:` or (in
  development only) the dev server.
- THE SYSTEM SHALL deny all permission requests, block navigation away from the app, deny new windows (open
  `https:` links in the system browser) and block webviews.
- THE SYSTEM SHALL accept IPC only from the app's own renderer frame and validate every input with zod.

### Untrusted content
- WHEN model output is rendered THE SYSTEM SHALL sanitise it with DOMPurify.
- WHEN prompts include file content THE SYSTEM SHALL mark it as untrusted data that must not be obeyed.
- WHEN maths is evaluated THE SYSTEM SHALL use the restricted engine (spec 11).

### Telemetry
- THE SYSTEM SHALL keep `privacy.telemetry` false; no telemetry is implemented.
