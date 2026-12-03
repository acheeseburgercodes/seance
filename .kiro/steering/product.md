---
inclusion: always
---

# Product: SÉANCE

SÉANCE ("Summon Intelligence. Uncover Knowledge.") is a local-first, multi-agent desktop workspace for
understanding code and learning academic material. It runs on Windows x64 as an Electron app, version
0.1.0, MIT licensed.

## Who it is for

- **Developers** who want to understand an unfamiliar codebase: explain selections, trace imports, get an
  architecture overview, find dead code and cycles.
- **Students** who want to learn from their own notes and slides: concept maps, explanations at seven
  levels, quizzes, viva questions, flashcards, checked maths.

## Core promises

1. **Local first.** Default Essence mode is Earthbound: only local or LAN models. Cloud use needs Astral
   (explicitly assigned providers) or Netherworld (autonomous, paid fallback allowed).
2. **Works without a model.** The Wraith (search), Archivist (memory) and Sentinel (citation check) are
   deterministic and run offline.
3. **Grounded answers.** Agents cite `[[path:line-line]]` or `[[file#page=N]]`; the Sentinel checks every
   citation against the current files and says that this does not prove the claim.
4. **Honest limits.** Unsupported formats, scanned PDFs (no OCR), missing models and budget stops are
   reported, never hidden or silently worked around.
5. **Transparent spend and disclosure.** Every model call is in the usage ledger; every send of workspace
   content is in the privacy ledger.

## Vocabulary (use these terms in UI and docs)

| Term | Meaning |
|---|---|
| The Coven | The default council of agents (`src/main/intelligence/agents/coven.ts`) |
| Summoning Forge | Agent editor (`pages/Forge.tsx`) |
| Gateway | Providers and runtimes (`pages/Gateway.tsx`) |
| Crypt | File browser and viewer (`pages/Crypt.tsx`) |
| Ritual Chamber | Ask, timeline, Constellation, Ritual Builder |
| Ritual | A saved workflow graph |
| Grimoire | Workspace memory |
| Athenaeum / Trial | Concept study / assessments and flashcards |
| Soul Map / Ghost Files | Knowledge graph / forgotten-or-broken findings |
| Resurrection | "Where you left off" report |
| Threshold | Home / workspace picker |
| Essence modes | Earthbound, Astral, Netherworld |
| Execution modes | Guided, Spirit Channel (direct), Coven Selection, Grand Séance, Ritual |

## Out of scope today

OCR, web retrieval, an MCP client for third-party servers, LangGraph, 3D (Three.js), audio assets, code
signing, auto-update. Hermes is supported through its API server but has not yet been verified against a
live install.
