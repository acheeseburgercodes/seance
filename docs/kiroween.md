# Kiroween 2026 submission: SÉANCE

**Category:** Costume Contest. **Tagline:** Every question summons a deeper understanding.

## The costume is the system

SÉANCE's supernatural theme maps one-to-one onto real behaviour:

| Costume | Real mechanism |
| --- | --- |
| Summoning an entity | An agent step starting; its sigil lights only on real `step.started` events |
| The ceremonial circle | The actual execution plan DAG; pulses travel only along edges into active steps |
| Orbiting symbols | Tool calls in flight |
| The Wraith drifting through the crypt | Deterministic FTS5 + symbol + import search, no model |
| The Sentinel | Mechanical verification of every `[[file:line]]` citation |
| The Grimoire | Workspace memory with stale flags when sources change |
| Ghost Files | Unreferenced files, unused exports, import cycles, broken imports |
| Resurrection | Diff of the project since your last visit |
| The Essence Meter | Real token and cost ledger against your budgets |
| Earthbound / Astral / Netherworld | Enforced data-sharing and spending policy |
| Project awakening | Real indexing progress; Soul Map nodes appear as files are indexed |

Black-and-purple gothic minimalism: Cinzel for ceremony, Cormorant Garamond for manuscript, Inter and JetBrains Mono for work. All sigils and the startup sequence are original vector drawings. Reduced-motion and low-performance modes give a conventional layout.

## Try it in five minutes

1. `npm install`, fetch native binaries (README), `npm run dev`.
2. Connect Ollama with `qwen2.5:3b` in the wizard (or continue without a model).
3. Open `examples/programming-workspace`, select `get()` in `src/cache.ts`, choose **Explain**.
4. Ask "Explain the complete architecture" and watch the Ritual Chamber.
5. Soul Map → **Ghost Files**: the circular import and the unreferenced `legacy-metrics.ts`.
6. Create a concept workspace "Fourier series", study a concept, then take a Trial.

## Kiro

Specs, steering and hooks are in `.kiro/`; see the README section "How Kiro was used".

## Evidence

- `npm test`: unit, integration and property-based tests (security, indexing, parsers, orchestration, budgets, Hermes contract, MCP server).
- `npm run test:e2e`: Playwright drives the built app through onboarding, offline search, provider setup in the Gateway, a grounded multi-agent answer with verified citations, the privacy ledger and restart persistence, failing on any renderer console error.
- Honest gaps: [limitations.md](limitations.md).
