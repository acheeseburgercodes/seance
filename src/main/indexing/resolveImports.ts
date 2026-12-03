import { posix } from 'node:path';

const JS_EXT = ['', '.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs', '.mts', '.cts', '.vue', '/index.ts', '/index.tsx', '/index.js', '/index.jsx'];

/**
 * Statically resolves an import specifier to a file in the workspace. Returns null when the target is
 * external (a package) or cannot be determined. Only verified matches against the known file set count.
 */
export function resolveImport(fromRel: string, specifier: string, language: string | null, files: Set<string>): string | null {
  const dir = posix.dirname(fromRel);
  const tryAll = (base: string, exts: string[]) => {
    for (const e of exts) {
      const cand = posix.normalize(base + e).replace(/^\.\//, '');
      if (!cand.startsWith('..') && files.has(cand)) return cand;
    }
    return null;
  };
  switch (language) {
    case 'typescript':
    case 'javascript':
    case 'vue': {
      if (specifier.startsWith('.')) {
        const base = posix.join(dir, specifier);
        // TS projects often import './x.js' that maps to './x.ts'
        return tryAll(base, JS_EXT) ?? tryAll(base.replace(/\.(m|c)?js$/, ''), JS_EXT);
      }
      if (specifier.startsWith('@/') || specifier.startsWith('~/')) return tryAll(posix.join('src', specifier.slice(2)), JS_EXT);
      return null;
    }
    case 'python': {
      const dots = /^\.+/.exec(specifier)?.[0].length ?? 0;
      const mod = specifier.slice(dots).replace(/\./g, '/');
      let base: string;
      if (dots > 0) {
        let d = dir;
        for (let i = 1; i < dots; i++) d = posix.dirname(d);
        base = mod ? posix.join(d, mod) : d;
      } else {
        // absolute import: try relative to the file's dir, then the workspace root, then src/
        return tryAll(posix.join(dir, mod), ['.py', '/__init__.py']) ?? tryAll(mod, ['.py', '/__init__.py']) ?? tryAll(posix.join('src', mod), ['.py', '/__init__.py']);
      }
      return tryAll(base, ['.py', '/__init__.py']);
    }
    case 'c':
    case 'cpp':
      return tryAll(posix.join(dir, specifier), ['']) ?? tryAll(specifier, ['']) ?? tryAll(posix.join('include', specifier), ['']) ?? findBySuffix(specifier, files);
    case 'go':
      return null; // module paths need go.mod resolution; reported as external
    case 'rust': {
      const m = /^(crate|super|self)::([A-Za-z0-9_]+)/.exec(specifier);
      if (!m) return null;
      const root = m[1] === 'crate' ? 'src' : dir;
      return tryAll(posix.join(root, m[2]!), ['.rs', '/mod.rs']);
    }
    case 'java':
    case 'kotlin': {
      const path = specifier.replace(/\.\*$/, '').replace(/\./g, '/');
      return findBySuffix(`${path}.java`, files) ?? findBySuffix(`${path}.kt`, files);
    }
    default:
      return null;
  }
}

function findBySuffix(suffix: string, files: Set<string>): string | null {
  for (const f of files) if (f === suffix || f.endsWith(`/${suffix}`)) return f;
  return null;
}
