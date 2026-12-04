# 15 — Visual overhaul and the Haunting (requirements)

The workspace is a clean, minimal productivity tool (Kiro / Linear / Obsidian). An optional, consent-gated psychological horror layer ("the Haunting") lives beside it as an independent, offline subsystem. The Haunting never alters real data, agent execution, provider status, security messages, academic content or memory.

## R1 Visual system
1. THE SYSTEM SHALL use Geist (sans and mono) for all interface text; no decorative or gothic display faces.
2. THE SYSTEM SHALL use matte near-black surfaces, hairline borders, a single lavender accent for focus/active state, and pumpkin orange only for rare highlights.
3. THE SYSTEM SHALL present a labelled, collapsible sidebar and distinct functional layouts per page.
4. WHEN an agent step is queued, running, completed or failed THE SYSTEM SHALL animate that agent's individually designed figure accordingly, driven only by real execution events.

## R2 Consent
1. WHEN SÉANCE starts for the first time THE SYSTEM SHALL ask the user to choose an experience level (Off, Atmosphere, Haunted, Nightmare) before anything horror-related is shown.
2. THE SYSTEM SHALL keep jump scares, audio and flashing disabled until the user enables each explicitly.
3. THE SYSTEM SHALL let the user change or fully disable the Haunting at any time in Settings, and reset the campaign.

## R3 Horror Director
1. THE SYSTEM SHALL decide scare eligibility deterministically from: level, consent, scare toggle, cooldown, per-session cap, idle time, page, window visibility, running executions, indexing, open dialogs and focused text inputs.
2. WHILE any execution is running, indexing is active, a dialog is open, or the user is typing THE SYSTEM SHALL NOT start a scare.
3. THE SYSTEM SHALL NOT start scares on the Gateway, Settings (except explicit preview) or during Trials.
4. WHEN a scare is playing AND the user presses any key or clicks THE SYSTEM SHALL end it immediately and stop audio.
5. WHEN reduced motion is on THE SYSTEM SHALL replace motion in scares with still frames and SHALL NOT flash unless flashing is enabled.

## R4 Campaign
1. THE SYSTEM SHALL provide thirteen interconnected mysteries: one on each of the twelve pages, plus a final naming in the old terminal.
2. THE SYSTEM SHALL validate answers deterministically in the main process and persist progress across restarts.
3. WHEN all twelve page fragments are recovered AND the Watcher is named THE SYSTEM SHALL unlock Room XIII, an interactive environment containing the conclusion and an ending choice.
4. THE Watcher's presence SHALL escalate with campaign progress (absent → reflections → passing shadows → watching eyes), and quiet down after the "rest" ending.

## R5 Environment
1. THE SYSTEM SHALL render an original layered haunted study (rain, moonlight, carved pumpkins, candlelight, fog, shadows, mirror, door) with mouse parallax.
2. Environmental objects SHALL be interactive and tied to the campaign, not decoration only.
3. Animation SHALL run on 2D canvas/SVG, pause when hidden, and disappear when the level is Off or low-performance mode is on.

## R6 Terminal
1. WHEN the Haunting is enabled THE SYSTEM SHALL offer a fictional terminal (Ctrl+`) whose commands only read and write campaign state.

## R7 Isolation and tests
1. Horror state SHALL be stored separately from workspace data and SHALL NOT be readable by agents, tools or exports.
2. Automated tests SHALL cover the puzzle registry, the Director's eligibility rules, persistence, isolation and the consent flow.
