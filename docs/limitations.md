# Known limitations

Stated plainly so nothing is over-claimed.

## Not implemented

- **OCR and image understanding.** Scanned PDFs and images are flagged as not understood. Multimodal providers are not yet used for images.
- **Web retrieval** for current facts. Answers use your material plus the model's general knowledge (labelled as such).
- **MCP client for third-party tool servers.** SÉANCE *serves* MCP tools to Hermes; it does not yet consume other MCP servers.
- **LangGraph** integration.
- **Three.js visualisations.** Effects use 2D canvas and SVG by design for low-end hardware.
- **Audio.** The Haunting's sounds are synthesised live with Web Audio (no recorded audio ships). They are off until you turn them on in Settings.
- **Haunting media** is a fixed set of public-domain and openly licensed clips and photographs (see `THIRD_PARTY_NOTICES.md`); it does not come from, or imitate, any game or film. Footage pauses under reduced motion and low-performance mode.
- **Symbolic integration / equation solving.** The maths engine evaluates, converts units, differentiates and simplifies; it does not integrate or solve symbolically.
- Parallel nodes in Rituals are fan-out markers; there is no explicit join node (the next node waits for all its inputs).

## Verified only against mocks

- **Hermes Agent**: contract-tested against the documented API, not yet against a live install. See [hermes.md](hermes.md#verification-status).
- **Cloud providers**: adapters follow each provider's public API and the OpenAI-compatible path is tested end to end with a mock server; Anthropic, Gemini and native Ollama streaming have not been exercised against the real services in this build.
- **Ollama model download** uses the real `/api/pull` stream but was not run here (no Ollama installed on the build machine).

## Platform and release

- Windows x64 only has been built and tested.
- **Electron 33.2.1 is end-of-life.** It was pinned because its binary was cached offline. Upgrade Electron (and the matching better-sqlite3 prebuild) before public release.
- Installer is unsigned; Windows SmartScreen will warn.
- No auto-update.

## Behaviour to be aware of

- Token counts are provider-reported where available; otherwise estimated at ~4 characters per token and labelled "est.". Cost is only computed from prices you enter.
- Windows may report GPU memory capped at 4 GB; recommendations are approximate.
- Import resolution is static: TypeScript/JavaScript relative and `@/` paths, Python relative/absolute modules, C/C++ includes, Rust `crate::`/`super::`, Java/Kotlin by path. Go modules, path aliases from `tsconfig` and dynamic imports are reported as unresolved. Ghost Files findings based on this are labelled heuristic.
- Model-graded answers in Trials are model judgement, and Sentinel verification checks citation locations, not truth.
