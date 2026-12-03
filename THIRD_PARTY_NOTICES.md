# Third-party software

SÉANCE bundles or depends on the following open-source projects. Full license texts ship inside each package under `node_modules/<name>/LICENSE`.

| Component | Purpose | License |
| --- | --- | --- |
| Electron | Desktop shell | MIT |
| React, React DOM | UI | MIT |
| Vite, electron-vite | Build | MIT |
| Tailwind CSS | Styling | MIT |
| Motion | Animation | MIT |
| Zustand | State | MIT |
| Monaco Editor, @monaco-editor/react | Code viewer | MIT |
| @xyflow/react (React Flow) | Soul Map and Ritual Builder | MIT |
| KaTeX | Mathematics | MIT |
| Mermaid | Diagrams | MIT |
| marked | Markdown | MIT |
| DOMPurify | HTML sanitisation | Apache-2.0 or MPL-2.0 |
| lucide-react | Icons | ISC |
| better-sqlite3 (with SQLite, FTS5) | Storage | MIT (SQLite: public domain) |
| web-tree-sitter, tree-sitter-wasms (grammars) | Syntax trees | MIT |
| pdfjs-dist | PDF text extraction | Apache-2.0 |
| mammoth | DOCX extraction | BSD-2-Clause |
| JSZip | PPTX/XLSX extraction | MIT or GPL-3.0 (used under MIT) |
| PapaParse | CSV | MIT |
| mathjs | Restricted maths engine | Apache-2.0 |
| chokidar | File watching | MIT |
| ignore | .gitignore rules | MIT |
| zod | Runtime validation | MIT |
| @modelcontextprotocol/sdk | MCP server for Hermes | MIT |
| Fontsource: Cinzel, Cormorant Garamond, Inter, JetBrains Mono | Fonts | SIL Open Font License 1.1 |

Hermes Agent (Nous Research) is **not bundled**. SÉANCE connects to a separately installed Hermes over its documented HTTP API. Sigils, glyphs and the startup sequence are original artwork drawn in code for this project. No audio assets are included.
