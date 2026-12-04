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

# Media in the Haunting

The optional Haunting uses real footage and photographs downloaded from Wikimedia Commons and bundled in
`src/renderer/assets/horror/`. Videos are Commons' own smaller transcodes; photographs were resized or
re-encoded as JPEG. No other changes were made to the files themselves; crops, filters and blending are
applied at display time. Nothing is fetched at runtime.

| File | Source | Author | License |
| --- | --- | --- | --- |
| `rain-window.webm` | [Raindrops against the window in the night city, Las Palmas](https://commons.wikimedia.org/wiki/File:Raindrops_against_the_window_in_the_night_city,_Las_Palmas.webm) | slavikfi (Vjatseslav Robtsenkov) | CC0 1.0 |
| `candle.webm` | [White candle video](https://commons.wikimedia.org/wiki/File:White_candle_video.webm) | Jahobr | CC0 1.0 |
| `fog.webm` | [Fog](https://commons.wikimedia.org/wiki/File:Fog.ogv) | Dotun55 | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) |
| `tv-noise.webm` | [Analog TV noise](https://commons.wikimedia.org/wiki/File:Analog_TV_noise.ogv) | JussiClone | [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/) |
| `doors-cobwebs.jpg` | [Open Doors And Cobwebs](https://commons.wikimedia.org/wiki/File:Open_Doors_And_Cobwebs_(24539329).jpeg) | Donnie Nunley | [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/) |
| `pumpkins-pair.jpg` | [Glowing Pumpkins 1](https://commons.wikimedia.org/wiki/File:Glowing_Pumpkins_1_(24113430620).jpg) | daryl_mitchell | [CC BY-SA 2.0](https://creativecommons.org/licenses/by-sa/2.0/) |
| `pumpkin-grin.jpg` | [Jackolantern 101031a](https://commons.wikimedia.org/wiki/File:Jackolantern_101031a.jpg) | Petey21 | Public domain |
| `pumpkin-window.jpg` | [Lit Jack-o'-lantern glowing menacingly](https://commons.wikimedia.org/wiki/File:Lit_Jack-o%27-lantern_glowing_menacingly.jpg) | huk_flickr | [CC BY 2.0](https://creativecommons.org/licenses/by/2.0/) |
| `spirit-tintype-1865.jpg` | [Spirit photograph of a woman with a hand on her face… (1865)](https://commons.wikimedia.org/wiki/File:Spirit_photograph_of_a_woman_with_a_hand_on_her_face_with_an_image_of_a_man_in_the_background_(1865).jpg) | Unidentified maker; George Eastman Museum | Public domain |
| `spirit-britten-mumler.jpg` | [Emma Hardinge Britten by Mumler](https://commons.wikimedia.org/wiki/File:Emma_Hardinge_Britten_by_Mumler.png) | William H. Mumler (via James Coates, 1911) | Public domain |
| `spirit-barrett-1924.jpg` | [William Barrett spirit photograph](https://commons.wikimedia.org/wiki/File:William_Barrett_spirit_photograph.png) | Helen C. Lambert, 1924 | Public domain |
| `spirit-evans-1897.jpg` | [Fake spirit photograph example](https://commons.wikimedia.org/wiki/File:Fake_spirit_photograph_example.png) | Henry Ridgely Evans, 1897 | Public domain |
| `spirit-carrington-1907.jpg` | [Spirit photograph fraud 2](https://commons.wikimedia.org/wiki/File:Spirit_photograph_fraud_2.png) | Hereward Carrington, 1907 | Public domain |

The CC BY-SA files keep their share-alike license; that applies to those media files, not to SÉANCE's code.
