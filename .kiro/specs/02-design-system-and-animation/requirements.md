# Requirements: Design System and Animation

SÉANCE has a dark, ceremonial visual language ("occult manuscript" on violet-black) that must stay legible,
accessible and cheap to render on modest Windows laptops.

## User stories

1. As a user, I want a distinctive atmosphere (fog, dust, sigils, glow) that never gets in the way of reading.
2. As a user sensitive to motion, I want one switch that removes animation everywhere.
3. As a user on a weak machine, I want a low-performance mode with no continuous effects.
4. As a learner, I want explanations rendered as readable documents with maths, diagrams and clickable
   citations.

## Acceptance criteria

### Tokens and typography
- WHEN any renderer component needs a colour THE SYSTEM SHALL use the shared tokens (abyss, void, obsidian,
  surface, rim, violet/spectral/deep/pale, moon, muted, ok, warn, bad) defined in `tailwind.config.js` and
  mirrored as CSS variables in `src/renderer/styles/index.css`.
- WHEN text is rendered THE SYSTEM SHALL use Inter for UI, Cinzel (`.rite`) for ceremonial labels, Cormorant
  Garamond (`.script`) for headings and quotes, and JetBrains Mono for code, all bundled locally via
  `@fontsource` (no network fonts).

### Motion
- WHEN `settings.reducedMotion` is true, or the OS reports `prefers-reduced-motion`, THE SYSTEM SHALL set
  `--fx` to 0, collapse CSS animation and transition durations, skip the startup cinematic and stop the
  ambient canvas.
- WHEN `settings.lowPerformance` is true THE SYSTEM SHALL not render the ambient canvas, grain overlay or
  cursor particles.
- WHEN the window is hidden THE SYSTEM SHALL skip ambient frames.
- WHEN `animationIntensity` changes THE SYSTEM SHALL scale glow and particle density through `--fx` and the
  canvas intensity factor.
- WHEN the app starts for the first time THE SYSTEM SHALL play a skippable startup cinematic of at most
  3.6 s, and SHALL mark it seen so it does not repeat.

### Reading surface
- WHEN model output is displayed THE SYSTEM SHALL render Markdown through `marked`, sanitise it with
  DOMPurify, render `$...$`/`$$...$$` with KaTeX (`trust: false`) and render ```mermaid blocks lazily with
  sanitised SVG.
- WHEN a citation tag appears THE SYSTEM SHALL render it as a `.cite` chip whose `data-status` reflects
  verification (`verified`, `stale`, `missing_file`, `out_of_range`) with distinct styling.

### Visualisation
- WHEN an execution plan is shown THE SYSTEM SHALL draw the Constellation from the plan's real steps and
  dependencies, with pulses only on edges into active steps.
- WHEN graphs are shown (Soul Map, Ritual Builder) THE SYSTEM SHALL use React Flow themed with the shared
  tokens, and compute Soul Map layout in a Web Worker.

### Audio
- WHEN the Audio settings are shown THE SYSTEM SHALL disable the ambient and interface sound toggles and say
  that this build ships no audio assets.
