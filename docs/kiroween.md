# Kiroween 2026 submission: SÉANCE

**Category:** Costume Contest (a spooky interface over a working tool). Frankenstein would also fit: local
models, cloud providers, Hermes Agent, tree-sitter, SQLite FTS5 and an MCP server stitched into one app.

**Tagline:** Summon Intelligence. Uncover Knowledge.

**License:** MIT (`LICENSE`). Bundled media keeps its own licences (`THIRD_PARTY_NOTICES.md`).

## What it is

SÉANCE is a Windows desktop workspace for understanding code and learning from your own notes. A council
of agents (the Coven) searches, explains, checks citations and remembers. It runs offline on a small local
model (tested with Ollama `qwen2.5:3b`) and never sends workspace content anywhere you did not allow.

On top of the working tool sits an optional psychological horror layer, **the Haunting**. It is off by
default and asked about once, on first run. When enabled, a figure called the Watcher appears in the rain
on the study window, the portrait on the wall changes, the lights flicker, and (only if you also allow jump
scares) four staged scares can play while you are idle. Twelve fragments hidden across the app spell a name;
typing it into the hidden terminal (`Ctrl+``) opens Room XIII.

## The costume is the system

| Costume | Real mechanism |
| --- | --- |
| Summoning an entity | An agent step starting; its figure animates only on real `step.started` events |
| The ceremonial circle | The actual execution plan DAG; pulses travel only along edges into active steps |
| The Wraith drifting through the crypt | Deterministic FTS5 + symbol + import search, no model |
| The Sentinel | Mechanical verification of every `[[file:line]]` citation |
| The Grimoire | Workspace memory with stale flags when sources change |
| Ghost Files | Unreferenced files, unused exports, import cycles, broken imports |
| Resurrection | What changed in the project since your last visit |
| Earthbound / Astral / Netherworld | Enforced data-sharing and spending policy |
| The Watcher | A pure, tested Director that never interrupts a running séance, indexing, typing, an open dialog, or the Gateway / Settings / Trial / Forge pages |

## The Haunting's media

Nothing in the haunted study or the scares is hand-drawn. It is composited from real footage and
photographs from Wikimedia Commons: rain on a night window, a candle, fog, analogue TV noise, carved
pumpkins, an abandoned corridor, and nineteenth-century spirit photographs (an 1865 tintype with a figure
standing behind the sitter, Mumler, Evans 1897, Carrington 1907, Barrett 1924). Every file is public domain
or openly licensed and credited in `THIRD_PARTY_NOTICES.md`. Files are bundled because the renderer's CSP
only allows local media. No frames from games or films are used.

## Try it in five minutes

1. Install `release/SÉANCE Setup 0.1.0.exe`, or build from source (README).
2. On first run choose **Haunted**, optionally allow jump scares, then **Continue**.
3. Connect Ollama with `qwen2.5:3b` in the wizard (or continue without a model).
4. Open `examples/programming-workspace`, select `get()` in `src/cache.ts`, choose **Explain**.
5. Ask "Explain the complete architecture" and watch the Ritual Chamber.
6. Back on the Threshold, knock three times on the window.
7. Settings → Haunted experience → **Preview** any scare. Any key ends it.

## How Kiro was used

- **Specs** (`.kiro/specs/`, 15 of them): requirements in EARS form, design and tasks for every subsystem,
  from architecture and providers to the Haunting (`15-haunting-and-visual-overhaul`). Tasks are ticked only
  when tested; remaining work is listed.
- **Steering** (`.kiro/steering/`): product vocabulary, tech stack, design language, agent behaviour,
  security boundaries, performance budgets, coding standards and testing rules. These kept a large
  codebase consistent: for example, the rule that agents are read-only and the rule that horror state never
  reaches agents or exports are enforced in code and tested.
- **Hooks** (`.kiro/hooks/`): typecheck on save, unit tests on main-process changes, a security review when
  IPC or preload code changes, and spec/task sync.
- **Agentic development**: Kiro probed the environment (native ABIs, cached Electron binary), read the
  current Hermes Agent API docs before writing its adapter, implemented in dependency order, ran a full
  real-model walkthrough against Ollama, and sourced and licence-checked the horror media.

## Evidence

- `npm run typecheck` (main and renderer projects).
- `npm test`: unit, integration and property-based tests (path guard, FTS sanitiser, cyclic plans, budgets,
  Hermes contract, MCP server, horror Director and campaign logic).
- `npm run test:e2e`: Playwright drives the built app through onboarding, offline search, provider setup,
  a grounded multi-agent answer with verified citations, the privacy ledger, restart persistence, the
  Haunting consent flow, a solved mystery, a scare preview dismissed by a key, and "Off removes everything",
  failing on any renderer console error.
- Screenshots: `docs/screenshots/` (v2-*). Real-model captures: `docs/preview/`.
- Honest gaps: [limitations.md](limitations.md).

## Submission checklist

- [x] Public repository with an OSI licence and the `.kiro/` directory committed
- [x] Working Windows build (`npm run dist`)
- [x] Public Windows x64 release with SHA-256 checksum
- [x] Write-up of Kiro usage (this file and the README)
- [x] Devpost-ready description and testing instructions (`docs/devpost-submission.md`)
- [x] Demo video rendered below the three-minute limit from real product captures
- [ ] Upload the demo publicly to YouTube and paste its URL into Devpost and `docs/devpost-submission.md`
- [ ] Submit the Devpost form: Costume Contest, repository URL, release URL, video URL and description
