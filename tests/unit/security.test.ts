import { mkdirSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { evaluateMath } from '../../src/main/academic/math';
import { isWithin, resolveInside } from '../../src/main/security/pathGuard';
import { isSensitiveName, isSensitivePath, redactSecrets } from '../../src/main/security/sensitive';
import { toFtsQuery } from '../../src/main/retrieval/search';
import { openDatabase } from '../../src/main/database/db';
import { tempDir } from './helpers';

describe('path guard', () => {
  const root = tempDir('guard-');
  mkdirSync(join(root, 'src'), { recursive: true });
  writeFileSync(join(root, 'src', 'a.ts'), 'x');
  const outside = tempDir('outside-');
  writeFileSync(join(outside, 'secret.txt'), 'secret');

  it('resolves normal relative paths', () => {
    expect(resolveInside(root, 'src/a.ts').toLowerCase()).toBe(join(root, 'src', 'a.ts').toLowerCase());
  });

  it.each(['../x', 'src/../../x', '..\\..\\Windows\\win.ini', 'C:\\Windows\\win.ini', '/etc/passwd', '\\\\server\\share\\x', 'a\0b'])('rejects %s', (p) => {
    expect(() => resolveInside(root, p)).toThrow();
  });

  it('rejects links whose target is outside the workspace', () => {
    try {
      symlinkSync(outside, join(root, 'escape'), 'junction');
    } catch {
      return; // environment cannot create junctions
    }
    expect(() => resolveInside(root, 'escape/secret.txt')).toThrow(/outside/);
  });

  it('property: no generated path ever resolves outside the root', () => {
    const seg = fc.oneof(fc.constant('..'), fc.constant('.'), fc.constant('src'), fc.constant(''), fc.stringMatching(/^[a-z]{1,5}$/));
    fc.assert(fc.property(fc.array(seg, { minLength: 1, maxLength: 8 }), fc.constantFrom('/', '\\'), (segs, sep) => {
      const p = segs.join(sep);
      try {
        const r = resolveInside(root, p);
        return isWithin(root, r);
      } catch {
        return true;
      }
    }), { numRuns: 400 });
  });
});

describe('sensitive data', () => {
  it.each(['.env', '.env.local', 'id_rsa', 'server.pem', 'credentials.json', 'secrets.yaml', 'terraform.tfstate', '.npmrc'])('flags %s', (n) => expect(isSensitiveName(n)).toBe(true));
  it.each(['env.ts', 'README.md', 'keyboard.ts', 'main.py'])('allows %s', (n) => expect(isSensitiveName(n)).toBe(false));
  it('flags nested paths', () => expect(isSensitivePath('config/.env.production')).toBe(true));
  it('redacts secrets before text leaves the machine', () => {
    const r = redactSecrets('key=sk-abcdefghijklmnopqrstuvwxyz123456 and AKIAABCDEFGHIJKLMNOP');
    expect(r.redactions).toBe(2);
    expect(r.text).not.toContain('sk-abc');
  });
});

describe('FTS query sanitisation', () => {
  const db = openDatabase(':memory:');
  db.exec("CREATE VIRTUAL TABLE t USING fts5(x)");
  db.prepare('INSERT INTO t VALUES (?)').run('summon the oracle getUserName');
  it('splits identifiers', () => {
    expect(toFtsQuery('getUserName')).toContain('"user"*');
  });
  it('property: arbitrary user input never produces an invalid MATCH expression', () => {
    fc.assert(fc.property(fc.string({ maxLength: 120 }), (s) => {
      const q = toFtsQuery(s);
      if (q === null) return true;
      db.prepare('SELECT count(*) FROM t WHERE t MATCH ?').get(q);
      return true;
    }), { numRuns: 500 });
  });
});

describe('restricted maths engine', () => {
  it('evaluates expressions and units', () => {
    expect(evaluateMath('2 * (3 + 4)').result).toBe('14');
    expect(evaluateMath('5 cm to mm').result).toContain('50');
    expect(evaluateMath('derivative(x^2 + 3x, x)').result).toBe('2 * x + 3');
  });
  it.each(['import({}, {override: true})', 'createUnit("foo")', 'evaluate("1+1")', 'parse("1")'])('blocks %s', (e) => {
    expect(evaluateMath(e).ok).toBe(false);
  });
});
