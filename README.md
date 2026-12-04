# SÉANCE — Summon Intelligence. Uncover Knowledge.

*Every question summons a deeper understanding.*

SÉANCE is a local-first, multi-agent desktop workspace for understanding codebases and learning academic material. You open a project or import your notes, and a council of agents (The Coven) explores, explains, verifies and remembers, with every claim tied to a clickable `file:line` citation. It runs on Windows with free local models through Ollama or any OpenAI-compatible server, and can also use cloud providers and a connected [Hermes Agent](https://github.com/NousResearch/hermes-agent) runtime.

Built for Kiroween 2026 with Kiro (see [How Kiro was used](#how-kiro-was-used) and [the submission write-up](docs/kiroween.md)).

[Download SÉANCE 0.1.0 for Windows x64](https://github.com/acheeseburgercodes/seance/releases/download/v0.1.0/SEANCE-Setup-0.1.0-x64.exe) · [Release notes and checksum](https://github.com/acheeseburgercodes/seance/releases/tag/v0.1.0) · [Devpost submission copy](docs/devpost-submission.md)

![Threshold with the Haunting on](docs/screenshots/v2-study-watcher.png)
![Crypt: a selection explained with verified citations](docs/screenshots/v2-crypt.png)
![Ritual Chamber: the real execution plan](docs/screenshots/v2-ritual.png)

> Screenshots use the bundled demo workspace and a mock local model so they are reproducible (`tests/e2e/shots-v2.spec.ts`).

## The Haunting (optional)

On first run SÉANCE asks whether you want a plain workspace, atmosphere only, or the full Haunting. It is off by default, jump scares need a second explicit switch, and any key ends a scare. When on, the Threshold becomes a study composited from real footage and nineteenth-century spirit photographs (all public domain or openly licensed, listed in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)); a figure called the Watcher escalates as you find twelve hidden fragments, and the name they spell opens Room XIII from the hidden terminal (`Ctrl+``). Scares never fire while a séance or indexing is running, while you type, in a dialog, or on the Gateway, Settings, Trial or Forge pages. Horror state lives in its own settings row; agents, tools and exports never see it.

| Scare previews (Settings → Haunted experience) | |
| --- | --- |
| ![Knock](docs/screenshots/v2-scare-1-knock.png) | ![Reflection](docs/screenshots/v2-scare-2-reflection.png) |
| ![Corridor](docs/screenshots/v2-scare-5-corridor.png) | ![Static](docs/screenshots/v2-scare-4-static.png) |

## What it does

| Area | What works today |
| --- | --- |
| **Workspaces** | Code, academic, research, concept (no files) and general workspaces, each with separate index, memory, conversations and progress. Folder open, file import, drag-and-drop. |
| **Indexing** | Recursive scan honouring `.gitignore` and your exclusions; secrets, `.env`, keys, dependency and build folders are always excluded. Tree-sitter symbols and imports for 20+ languages; PDF (per page), DOCX, PPTX (per slide), XLSX (per sheet), CSV, notebooks, Markdown. Live file watching, incremental reindex, pause/resume/cancel. |
| **Retrieval** | SQLite FTS5 + identifier-aware filename/symbol matching + optional local embeddings, fused by reciprocal rank, packed into a token budget. |
| **The Coven** | Medium (supervisor), Wraith (search, offline), Architect (static structure + model), Oracle (teacher), Archivist (memory, offline), Sentinel (citation verifier, offline), Alchemist (maths with a restricted engine), Spectre (examiner), and Hermes when connected. All editable; create your own in the Summoning Forge. |
| **Orchestration** | Guided Séance (deterministic routing, model planner only when ambiguous), Spirit Channel (one agent), Coven Selection (only chosen agents), Grand Séance (autonomous supervisor, bounded), Rituals (visual workflows with conditions, approvals, verification). Concurrency, budgets, timeouts, cancellation, partial results. |
| **Providers** | OpenAI, Anthropic, Gemini, Groq, OpenRouter, DeepSeek, Mistral, custom OpenAI-compatible, Ollama, LM Studio, llama.cpp, LocalAI, vLLM. Per-provider limits, retries, fallback, budgets, connection tests, model discovery. Keys encrypted with Windows DPAPI. |
| **Hermes** | Connects to the Hermes API server (`/v1/runs` + run events SSE + stop). Tool calls and subagent delegations stream into the timeline. SÉANCE serves its read-only project tools to Hermes over a local MCP server. |
| **Understanding** | Possession Mode actions on any selection, dependency drawer, Soul Map (verified vs inferred links), Ghost Files (unreferenced files, unused exports, cycles, broken imports, stale notes), Resurrection (what changed since your last visit). |
| **Learning** | Concept maps from a topic or your material, seven explanation levels, KaTeX maths, Mermaid diagrams, maths scratchpad, flashcards with spaced review, Trials with 8 question types, deterministic and model grading, mastery that only rises through assessment. |
| **Memory** | The Grimoire: searchable, editable, pinnable notes and saved answers; stale flags when sources change; session archive; export without credentials; per-conversation memory off switch. |
| **Cost and privacy** | Essence modes (Earthbound local-only by default, Astral, Netherworld), usage ledger with provider-reported or labelled-estimate tokens, daily/monthly budgets, and a privacy ledger of every send of workspace content. No telemetry. |

## Quick start (development)

Requirements: Windows 10/11 x64, Node.js 20.19+ (22 or 24 tested), Git.

```powershell
git clone <this repo> seance
cd seance
npm install
# npm 12 blocks install scripts; fetch the native pieces explicitly:
node node_modules/electron/install.js
cd node_modules/better-sqlite3; npx --no-install prebuild-install --runtime electron --target 33.2.1 --arch x64; cd ../..
npm run dev
```

Other scripts: `npm run typecheck`, `npm test` (Vitest inside Electron's Node), `npm run test:e2e` (builds, then Playwright drives the real app), `npm run dist` (NSIS installer in `release/`). The app icon is `assets/icon.svg`; regenerate `assets/icon.png` with `node_modules\electron\dist\electron.exe scripts/render-icon.cjs`.

Prebuilt installer: [`SEANCE-Setup-0.1.0-x64.exe`](https://github.com/acheeseburgercodes/seance/releases/download/v0.1.0/SEANCE-Setup-0.1.0-x64.exe). It is unsigned, so SmartScreen will warn. Verify SHA-256 `37D72B61F861B49E48BBEE4742FF6387455F419072F1213A45757B2900101A03` before running.

## First run

1. The onboarding wizard detects Ollama, LM Studio, llama.cpp, vLLM and LocalAI, reads your RAM and GPU, and recommends models. Nothing is downloaded without confirmation. Guide: [docs/local-models.md](docs/local-models.md).
2. Open a project folder or import documents. Try the demo workspaces in [`examples/`](examples/README.md).
3. Select code in the Crypt and choose **Explain**, or ask the Coven a question.

Without any model you can still browse, search, trace dependencies, view the Soul Map and Ghost Files, and read the Grimoire.

## Documentation

- [Architecture](docs/architecture.md)
- [Local models](docs/local-models.md) · [Cloud providers](docs/cloud-providers.md)
- [Hermes integration](docs/hermes.md) · [External agent protocol](docs/external-agent-protocol.md)
- [Creating agents and rituals](docs/agents.md)
- [Security and privacy](docs/security.md)
- [Known limitations](docs/limitations.md)
- [Kiroween submission](docs/kiroween.md)
- [Devpost-ready description and testing instructions](docs/devpost-submission.md)
- [Third-party notices](THIRD_PARTY_NOTICES.md)

## How Kiro was used

The `.kiro/` directory is part of the repository:

- **`.kiro/specs/`**: 15 specs (requirements in EARS form, design, tasks) covering architecture, design system, providers, runtimes, Hermes, agent configuration, orchestration, indexing, retrieval and memory, project intelligence, academic learning, graphs, security, testing/distribution, and the Haunting with the visual overhaul. `tasks.md` files mark only tested work as done and list what remains.
- **`.kiro/steering/`**: product, tech, design language, agent behaviour, security boundaries, performance, coding standards and testing rules that Kiro applies while editing.
- **`.kiro/hooks/`**: typecheck on save, unit tests on main-process changes, a security review whenever IPC or preload code changes, and spec/task sync.

Kiro was used to explore the environment (native module ABIs, cached Electron binary), read the current Hermes Agent API documentation before writing the adapter, implement the code in dependency order, and run the unit, property-based and end-to-end tests that gate each milestone.

## License

MIT. See [LICENSE](LICENSE).
