// One-off migration: v1 gothic hex literals -> v2 matte palette, across the renderer (UTF-8 safe).
import { readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const MAP = {
  '#8950E6': '#9d8cf2', '#5522A8': '#3b3466', '#A779FF': '#b4a5ff', '#D5BFFF': '#d9d2ff', '#2D203F': '#26262b', '#1d1528': '#1f1f23',
  '#3a2a52': '#33333a', '#15101D': '#17171a', '#0E0B14': '#111113', '#030205': '#070708', '#08070B': '#0c0c0e', '#1a1325': '#1a1a1e',
  '#0b0910': '#0b0b0d', '#c9bdd8': '#c4c4cc', '#93899F': '#8b8b94', '#EEEAF4': '#ececef', '#1f1630': '#1c1c20', '#5d4f70': '#5c5c66',
  '#4a3d5c': '#3f3f47', '#140f1d': '#141417', '#e4dcef': '#d6d6dc', '#B892FF': '#c3b8ff', '#7C5CFF': '#8f80e8',
};
const changed = [];
const walk = (d) => {
  for (const n of readdirSync(d)) {
    const p = join(d, n);
    if (statSync(p).isDirectory()) walk(p);
    else if (/\.(tsx?|css)$/.test(n)) {
      const src = readFileSync(p, 'utf8');
      let out = src;
      for (const [a, b] of Object.entries(MAP)) out = out.replace(new RegExp(a, 'gi'), b);
      if (out !== src) { writeFileSync(p, out, 'utf8'); changed.push(p); }
    }
  }
};
walk('src/renderer');
console.log(changed.join('\n'));
