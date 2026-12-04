# Devpost submission copy

## Project name

SÉANCE — Summon Intelligence. Uncover Knowledge.

## Tagline

A local-first Coven that turns unfamiliar code and private course notes into cited, inspectable understanding — with an optional psychological Haunting.

## Category

Costume Contest

SÉANCE is a complete working intelligence and learning workspace whose horror interface reinforces the real system: agents are summoned, the execution plan is a ceremonial circle, the Wraith searches the Crypt, the Sentinel verifies citations, and the Grimoire remembers. The costume is optional, consented and never mixed into agent context or exports.

## What it does

SÉANCE is a Windows desktop app for two jobs that usually fragment across tools:

1. Developers can open an unfamiliar codebase, select exact lines, ask for explanations, trace dependencies, inspect unused exports and broken imports, and watch a bounded multi-agent plan run. Every answer keeps clickable `file:line` citations; the deterministic Sentinel verifies that cited ranges exist in the current project.
2. Students can import notes, PDFs, slides, spreadsheets and notebooks, build concept maps, request explanations at seven levels, check maths with a restricted engine, create flashcards and take eight kinds of assessments. Mastery rises through graded work, not chat activity.

The default Earthbound mode permits only local or LAN models. Cloud providers require an explicit Astral or Netherworld policy. Credentials are encrypted with Windows DPAPI; every model call appears in the usage ledger and every disclosure of workspace content appears in the privacy ledger. Deterministic search, memory and citation verification continue to work without a model.

The optional Haunting is off by default. The first run asks for Plain, Atmospheric or Haunted; jump scares require a second switch and any key dismisses them. A tested Director suppresses scares while indexing, during a séance, while typing, in dialogs, and on sensitive pages. Twelve fragments hidden across the interface reveal Room XIII. Horror state never reaches agents, tools or exports.

## How Kiro was used

Kiro was the engineering process, not a code-completion afterthought.

- **Spec-driven development:** 15 specs in `.kiro/specs/` each contain EARS requirements, design and task files. Work was implemented in dependency order and tasks were checked only after their acceptance evidence passed.
- **Steering:** eight focused documents in `.kiro/steering/` preserve product vocabulary, architectural separation, security boundaries, performance budgets, design language, agent behaviour, coding standards and testing rules. The strongest rule — agents are read-only — is structural and tested, not just prompted.
- **Hooks:** `.kiro/hooks/` runs type checks on save, unit tests on main-process changes, security review when IPC or preload changes, and spec/task synchronisation.
- **Kiro Crew:** the project was built through a Kiro Crew workspace. The crew explored the local toolchain and Electron ABI, investigated the current Hermes Agent API, implemented and repaired features, and ran the real-model preview that produced `docs/preview/`.
- **MCP and runtimes:** SÉANCE contains a local, bearer-authenticated MCP server that exposes read-only project tools to a connected Hermes runtime while the app streams `/v1/runs` events back into the visible timeline.
- **Property-based testing:** fast-check probes path containment, FTS query sanitisation and cyclic-plan rejection beyond hand-picked examples.
- **Evidence over claims:** the repository includes reproducible screenshot suites, 91 unit/integration/property tests, Playwright end-to-end coverage, and a real Ollama walkthrough whose log reports zero renderer errors.

This strategy made the specs the contract, steering the permanent judgement layer, hooks the feedback loop and tests the definition of done. That was materially different from an unconstrained vibe-coding loop.

## Challenges

The hardest boundary was native desktop AI without hand-waving about trust. Electron's renderer is sandboxed; every IPC input is Zod-validated; workspace paths cannot escape through links or traversal; sensitive files are excluded before indexing; model payloads are redacted and logged; and provider policy is enforced in code. Native SQLite and tree-sitter also had to use Electron's exact ABI, so Kiro first probed the environment and documented the repeatable install path.

The second challenge was making horror functional rather than decorative. The same event system that drives real agent state drives the ceremonial interface, while a separate, tested horror Director prevents the costume from interrupting work or leaking into intelligence features.

## Accomplishments

- A working Windows x64 installer with a published SHA-256 checksum.
- Local-first multi-agent execution with deterministic offline agents and real citation verification.
- A single security model across files, providers, runtimes, IPC, secrets, budgets and disclosures.
- Code-understanding and academic-learning workflows in one coherent desktop product.
- An optional haunted campaign built from public-domain and openly licensed media, with explicit consent and accessibility safeguards.
- A complete Kiro evidence trail: specs, steering, hooks, Crew history, tests and reproducible captures.

## What we learned

Agentic development improved when every kind of guidance had one job. Specs stated observable behaviour, steering handled durable judgement, hooks caught local regressions and tests closed the loop. The most useful shift was treating prompts as coordination, never as security: trust boundaries are enforced by types, allowlists, path guards, encryption and policy checks.

## What's next

Upgrade Electron before a general release, add OCR for scanned PDFs, code-sign the installer, test the Hermes adapter against more live configurations, and add an optional local embedding model path. The honest current limits are maintained in `docs/limitations.md`.

## Links

- Source: https://github.com/acheeseburgercodes/seance
- Windows x64 release: https://github.com/acheeseburgercodes/seance/releases/tag/v0.1.0
- Direct installer: https://github.com/acheeseburgercodes/seance/releases/download/v0.1.0/SEANCE-Setup-0.1.0-x64.exe
- Demo video: **paste the public YouTube URL here after upload**

## Judge testing instructions

1. Download `SEANCE-Setup-0.1.0-x64.exe` from the GitHub release and verify SHA-256 `37D72B61F861B49E48BBEE4742FF6387455F419072F1213A45757B2900101A03`.
2. The installer is unsigned, so Windows SmartScreen may require **More info → Run anyway**.
3. On first run choose **Haunted** (or **Plain**), then continue without a model. The offline Wraith, Archivist and Sentinel remain available.
4. Open `examples/programming-workspace`, select `get()` in `src/cache.ts`, and choose **Explain**. For a model-backed answer, connect Ollama with `qwen2.5:3b` in Gateway first.
5. Ask “How does the cache evict entries?” and inspect the Crypt answer, Ritual Chamber, Timeline and citation verification.
6. Optional costume path: knock three times on the Threshold window, or use Settings → Haunted experience → Preview. Any key ends a scare.

No account or login is required. Keep the release available free of charge through the judging period.

## Submission fields

- Repository URL: `https://github.com/acheeseburgercodes/seance`
- Functional application URL: `https://github.com/acheeseburgercodes/seance/releases/tag/v0.1.0`
- Category: `Costume Contest`
- Bonus: `Best Demo` is automatic for eligible top-scoring presentations; add Student / Kiro Crew / Blog / Social only if the entrant satisfies those separate conditions.
