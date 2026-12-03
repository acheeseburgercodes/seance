import { realpathSync, lstatSync } from 'node:fs';
import { isAbsolute, normalize, relative, resolve, sep } from 'node:path';
import { SeanceError } from '../util';

/**
 * Resolves a workspace-relative path to an absolute path, refusing anything that escapes the root:
 * `..` traversal, absolute paths, drive letters, UNC paths, NUL bytes, and symlinks/junctions whose
 * real target lies outside the root. This is the single gate for every agent and tool file access.
 */
export function resolveInside(root: string, relPath: string): string {
  if (typeof relPath !== 'string' || relPath.length === 0 || relPath.length > 1024) {
    throw new SeanceError('path_invalid', 'Invalid path');
  }
  if (relPath.includes('\0')) throw new SeanceError('path_invalid', 'Path contains NUL');
  const cleaned = relPath.replace(/\\/g, '/');
  if (isAbsolute(cleaned) || /^[a-zA-Z]:/.test(cleaned) || cleaned.startsWith('//')) {
    throw new SeanceError('path_outside', 'Absolute paths are not allowed');
  }
  const rootReal = realpathSync.native(resolve(root));
  const target = resolve(rootReal, normalize(cleaned));
  if (!isWithin(rootReal, target)) throw new SeanceError('path_outside', 'Path escapes the workspace');

  // Resolve symlinks / junctions. A missing file is allowed to fail later at read time.
  let real: string;
  try {
    real = realpathSync.native(target);
  } catch {
    return target;
  }
  if (!isWithin(rootReal, real)) throw new SeanceError('path_outside', 'Link target lies outside the workspace');
  return real;
}

export function isWithin(root: string, target: string): boolean {
  const rel = relative(root.toLowerCase(), target.toLowerCase());
  return rel === '' || (!rel.startsWith('..') && !isAbsolute(rel) && !rel.startsWith(`..${sep}`));
}

export function toRel(root: string, abs: string): string {
  return relative(root, abs).split(sep).join('/');
}

export function isSymlink(abs: string): boolean {
  try {
    return lstatSync(abs).isSymbolicLink();
  } catch {
    return false;
  }
}
