import { readFileSync } from 'node:fs';
import { lstat, readdir, realpath, stat } from 'node:fs/promises';
import { join } from 'node:path';
import ignore, { type Ignore } from 'ignore';
import { isWithin, toRel } from '../security/pathGuard';
import { DEFAULT_IGNORED_DIRS, isBinaryExt, isSensitiveName } from '../security/sensitive';

export interface ScannedFile { relPath: string; absPath: string; size: number; mtime: number }
export interface ScanResult { files: ScannedFile[]; skipped: Array<{ relPath: string; reason: string }>; truncated: boolean }

export interface ScanOptions {
  exclusions: string[];
  maxFiles: number;
  maxFileSizeBytes: number;
  shouldStop?: () => boolean;
  onDiscover?: (count: number) => void;
}

/** Builds the exclusion predicate shared by the scanner and the file watcher. */
export function buildFilter(root: string, exclusions: string[]): (relPath: string, isDir: boolean) => string | null {
  const user = ignore().add(exclusions);
  const gitignores = new Map<string, Ignore | null>();
  const gitignoreFor = (dirRel: string): Ignore | null => {
    if (gitignores.has(dirRel)) return gitignores.get(dirRel) ?? null;
    let ig: Ignore | null = null;
    try {
      const content = readFileSync(join(root, dirRel, '.gitignore'), 'utf8');
      ig = ignore().add(content);
    } catch { /* no .gitignore here */ }
    gitignores.set(dirRel, ig);
    return ig;
  };
  return (relPath, isDir) => {
    const segs = relPath.split('/');
    const name = segs[segs.length - 1]!;
    if (isDir && DEFAULT_IGNORED_DIRS.has(name)) return 'dependency or generated directory';
    if (isSensitiveName(name)) return 'sensitive file (credentials, keys or environment)';
    const ext = name.includes('.') ? name.split('.').pop()!.toLowerCase() : '';
    if (!isDir && (isBinaryExt(ext) || name.endsWith('.min.js'))) return 'binary or generated file';
    const probe = isDir ? `${relPath}/` : relPath;
    if (user.ignores(probe)) return 'user exclusion rule';
    // Apply every ancestor .gitignore with paths relative to that directory.
    for (let i = 0; i < segs.length; i++) {
      const dirRel = segs.slice(0, i).join('/');
      const ig = gitignoreFor(dirRel);
      if (!ig) continue;
      const sub = segs.slice(i).join('/') + (isDir ? '/' : '');
      if (ig.ignores(sub)) return '.gitignore';
    }
    return null;
  };
}

export async function scanDirectory(root: string, opts: ScanOptions): Promise<ScanResult> {
  const rootReal = await realpath(root);
  const filter = buildFilter(rootReal, opts.exclusions);
  const files: ScannedFile[] = [];
  const skipped: Array<{ relPath: string; reason: string }> = [];
  let truncated = false;
  const stack: string[] = [rootReal];
  while (stack.length) {
    if (opts.shouldStop?.()) break;
    const dir = stack.pop()!;
    let entries;
    try {
      entries = await readdir(dir, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const e of entries) {
      const abs = join(dir, e.name);
      const rel = toRel(rootReal, abs);
      let isDir = e.isDirectory();
      let isFile = e.isFile();
      if (e.isSymbolicLink()) {
        // Follow links only when their real target stays inside the workspace; never follow linked directories.
        try {
          const target = await realpath(abs);
          if (!isWithin(rootReal, target)) { skipped.push({ relPath: rel, reason: 'link points outside the workspace' }); continue; }
          const st = await stat(target);
          if (st.isDirectory()) { skipped.push({ relPath: rel, reason: 'linked directory not followed' }); continue; }
          isFile = st.isFile();
          isDir = false;
        } catch {
          skipped.push({ relPath: rel, reason: 'broken link' });
          continue;
        }
      }
      const reason = filter(rel, isDir);
      if (reason) {
        if (!isDir || !DEFAULT_IGNORED_DIRS.has(e.name)) skipped.push({ relPath: rel, reason });
        continue;
      }
      if (isDir) { stack.push(abs); continue; }
      if (!isFile) continue;
      const st = await lstat(abs).catch(() => null);
      if (!st) continue;
      if (st.size > opts.maxFileSizeBytes) { skipped.push({ relPath: rel, reason: `larger than ${Math.round(opts.maxFileSizeBytes / 1024)} KB limit` }); continue; }
      if (files.length >= opts.maxFiles) { truncated = true; break; }
      files.push({ relPath: rel, absPath: abs, size: st.size, mtime: Math.floor(st.mtimeMs) });
      if (files.length % 200 === 0) opts.onDiscover?.(files.length);
    }
    if (truncated) break;
  }
  opts.onDiscover?.(files.length);
  return { files, skipped, truncated };
}
