# 15 — Visual overhaul and the Haunting (design)

## Visual system
- Tokens in `tailwind.config.js` keep their names (`abyss`, `surface`, `rim`, `violet.*`, `moon`, `muted`) but map to a neutral matte palette: `#09090b` base, `#111113` panels, `#18181b` raised, `#26262b` hairlines, lavender `#b4a5ff` accent, pumpkin `#f08a3c` highlight. Existing pages inherit the new look without forking.
- `.rite` / `.script` utility classes are redefined as Geist label/title styles; no serif or display faces remain.
- `layouts/Shell.tsx`: labelled sidebar (Kiro-like), workspace switcher, essence control, and a small **reliquary** window at the bottom of the sidebar where each page's haunting trace lives (never over working content).
- `components/AgentFigure.tsx`: nine individually drawn monoline figures. Animation states come from `StepState` (dormant / queued / active / completed / failed), which only real `ExecutionEvent`s set.

## The Haunting (independent subsystem)
```
src/shared/horror/      pure, offline, tested
  mysteries.ts          13-entry registry, deterministic answer checks, letters, story pages
  director.ts           eligibility + scheduling (pure function of context, state, clock, rng)
  types.ts              HorrorState, prefs, levels
src/main/horror/store.ts    persistence in its own settings row (`horror`), answer validation
src/renderer/horror/
  store.ts              zustand mirror of HorrorState + live context
  HorrorRoot.tsx        mounts director loop, overlays, terminal, consent
  audio.ts              Web Audio synthesis (rain, drone, knocks, breath, stinger), spatial panning
  scares/*.tsx          Reflection, Corridor, Static, Knock — each a timed state machine
  study/HauntedStudy.tsx layered SVG + rain canvas, parallax, interactive objects
  traces/*.tsx          the twelve page mysteries rendered in the sidebar reliquary
  Terminal.tsx          fictional terminal (Ctrl+`), commands only touch campaign state
  Consent.tsx           first-run level choice
pages/RoomXIII.tsx      unlocked secret environment and ending
```

### Director rules (in order)
1. Level must be `haunted`/`nightmare`, consent given, `jumpScares` on (preview bypasses only this and cooldown, never the busy checks).
2. Blocked while: execution running, indexing, dialog open, text input focused, window hidden, page in {gateway, settings, trial}.
3. Requires idle ≥ 45 s (haunted) / 25 s (nightmare).
4. Cooldown 25 min / 9 min since last scare; session cap 2 / 5.
5. Probability gate from injected RNG; candidate scares filtered by campaign progress (stronger ones later).

Ambient manifestations (shadows, reflections, eyes) use the same busy checks but no cooldown cap and never block input.

### Campaign
Twelve page fragments each reveal one letter; in fragment order they spell **ADELINEMARSH**, the Watcher's name. The thirteenth mystery is naming her in the terminal (`name adeline marsh`), which unlocks Room XIII. Answers are normalised (case, spacing, punctuation) and checked in the main process; the renderer cannot mark a mystery solved without a valid answer.

### Isolation
Horror state lives in `settings` key `horror`, is excluded from workspace exports, has no agent tool, and its IPC channels cannot read or write any other table. Horror overlays are `pointer-events: none` except an active scare, which dismisses on any input.
