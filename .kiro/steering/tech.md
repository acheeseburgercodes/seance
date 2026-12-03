---
inclusion: always
---

# Technical architecture

- **Shell:** Electron 33.2.1 (pinned because its binary is cached offline; upgrade before release). Main process in `src/main`, sandboxed preload in `src/preload`, React renderer in `src/renderer`, shared contracts in `src/shared`.
- **Build:** electron-vite 6 + Vite 6. Main and preload are bundled to CJS; dependencies are externalised.
- **Storage:** one SQLite database (better-sqlite3 11.10, FTS5) at `userData/seance.sqlite`. Schema changes are append-only migrations in `src/main/database/migrations.ts`.
- **Parsing:** web-tree-sitter 0.22.6 with `tree-sitter-wasms` grammars, pdfjs-dist 4 (legacy build, `isEvalSupported: false`), mammoth, JSZip (PPTX/XLSX), PapaParse.
- **Layers stay independent:** providers (`intelligence/providers`) ⟂ runtimes (`intelligence/runtimes`) ⟂ orchestration (`intelligence/orchestration`) ⟂ retrieval/memory ⟂ UI. Wire them only in `src/main/services.ts`.
- **IPC:** a single invoke channel. Every channel is declared in `src/shared/ipc.ts` with a Zod input schema and a typed output; handlers live in `src/main/ipc/handlers.ts`.
- **Native ABI:** tests run inside Electron's Node (`scripts/run-tests.mjs`, `ELECTRON_RUN_AS_NODE=1`) so better-sqlite3 has one binary. npm 12 blocks install scripts: after installing, run `node node_modules/electron/install.js` and `prebuild-install --runtime electron --target 33.2.1` in `node_modules/better-sqlite3`.
- **Renderer state:** Zustand stores in `src/renderer/stores`. Execution events stream on `exec.event` and are reduced in `stores/executions.ts`.
