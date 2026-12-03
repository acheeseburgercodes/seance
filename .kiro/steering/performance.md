---
inclusion: always
---

# Performance

- **Target hardware:** a 16 GB RAM laptop with a 4 GB GPU. Model recommendations (`providers/catalog.ts`) must reflect that; never assume large contexts locally.
- **Never block the main process:** the indexer yields with `setImmediate` between files, skips unchanged files by size+mtime then hash, and throttles progress events to ~8/s.
- **Never block the renderer:** graph layout runs in `features/soulmap/layout.worker.ts`; Mermaid is lazy-loaded; pages are code-split with `React.lazy`.
- **Tokens are a resource:** retrieve relevant chunks only (`SearchService.context` with a budget), deduplicate overlapping ranges, reuse cached selection explanations keyed by file hash, and do not call every agent for every request.
- **Effects:** 2D canvas only (no continuous WebGL), ≤24 fps, paused when hidden; low-performance mode disables all ambient effects.
- **Limits are settings:** max file size, max files, concurrency and per-request budgets live in `AppSettings`; do not hard-code new ones.
- Build with `NODE_OPTIONS=--max-old-space-size=3072` on low-memory machines (Monaco and Mermaid are large).
