# Design: Design System and Animation

## Components and files

| Concern | Path | Notes |
|---|---|---|
| Tokens | `tailwind.config.js`, `src/renderer/styles/index.css` | Same hex values in both; `--fx` CSS variable carries animation intensity |
| Primitives | `src/renderer/components/ui.tsx` | Button, Panel, Field, Input, Select, Textarea, Toggle, Badge, Progress, Empty |
| Glyphs | `src/renderer/components/Sigil.tsx` | Original line-art SVG sigils per agent avatar key; no third-party art |
| Ambient | `src/renderer/effects/Ambient.tsx` | 2D canvas fog + dust at ~24 fps, SVG grain overlay, optional cursor trail |
| Startup | `src/renderer/effects/Startup.tsx` | `motion` path-draw sigil + logotype, 3.6 s, click/key to skip |
| Page transitions | `src/renderer/App.tsx` | `AnimatePresence` fade/rise, 0.18 s, 0 s under reduced motion |
| Markdown | `src/renderer/components/Markdown.tsx` | marked → KaTeX slots → DOMPurify; Mermaid loaded on demand |
| Code viewer | `src/renderer/components/CodeView.tsx` | Monaco core + Monarch, bundled locally, read-only, selection highlight classes |
| Plan view | `src/renderer/features/ritual/Constellation.tsx` | SVG positions by dependency depth |
| Graphs | `src/renderer/pages/SoulMap.tsx`, `src/renderer/features/ritual/RitualBuilder.tsx` | `@xyflow/react`; layout in `features/soulmap/layout.worker.ts` |
| Essence meter | `src/renderer/components/EssenceMeter.tsx` | Mode plus real usage vs budgets |

## Motion pipeline

`App.tsx` writes `--fx = reducedMotion ? 0 : animationIntensity` on `<html>` and toggles the `.reduced`
class, which forces near-zero animation/transition durations. `index.css` also sets `--fx: 0` under
`prefers-reduced-motion`. The ambient effect checks `lowPerformance`, `reducedMotion`, intensity and the
fog/particles toggles before creating a canvas; frames are throttled to 42 ms and skipped while
`document.hidden`. Device pixel ratio is capped at 1.5.

## Key decisions

- **No WebGL / Three.js.** Atmosphere is 2D canvas and SVG to avoid continuous GPU load on integrated
  graphics. Three.js is not a dependency.
- **Opacity-only node entrance** on the Soul Map because React Flow positions nodes with `transform`.
- **Fonts and Monaco are bundled** so the strict CSP (`script-src 'self'`) holds and the app works offline.
  `style-src 'unsafe-inline'` is allowed because Monaco, KaTeX and Mermaid inject styles.
- **Model output is untrusted HTML input**: every render path goes through DOMPurify, including Mermaid SVG.
- **Audio is scaffolding only**: settings exist (`audio.ambient`, `audio.ui`, `volume`) and the toggles are
  disabled in `src/renderer/pages/Settings.tsx`.
