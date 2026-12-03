---
inclusion: fileMatch
fileMatchPattern: "src/renderer/**"
---

# Design language

- **Palette:** predominantly black (`abyss #030205`, `void #08070B`, `obsidian #0E0B14`, `surface #15101D`), borders `rim #2D203F`. Purple (`violet #8950E6`, `spectral #A779FF`, `deep #5522A8`, `pale #D5BFFF`) is reserved for active states, highlights and real activity. Status colours `ok/warn/bad` only for meaning.
- **Type:** Cinzel (`.rite`) for short ceremonial labels only; Cormorant Garamond (`.script`) for titles and manuscript accents; Inter for interface text; JetBrains Mono for code, paths and numbers. Never set long text in Cinzel.
- **Surfaces:** `.panel` (matte, inner violet breath, hairline rim). Do not make every element a glowing card; glow marks the current focus or an active agent.
- **Motion carries state.** Agent sigils illuminate only for queued/active/completed/failed steps from real events. Pulses travel only along edges of active plan steps. Nothing animates to imply thinking when idle.
- **Respect settings:** read `--fx` (animation intensity) for glow and shadows; honour `reducedMotion`, `lowPerformance` and the per-effect toggles. Ambient canvas runs ≤24 fps and pauses when hidden.
- **Copy:** themed nouns from `product.md` for places and agents; plain words for actions and errors ("Cancel", "Save", "Provider unreachable").
- **Accessibility:** every icon-only button has `aria-label`; every visual-only view has a text alternative (Timeline for the Constellation).
