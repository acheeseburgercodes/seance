export type Command =
  | { op: 'GET'; key: string }
  | { op: 'SET'; key: string; value: string; ttlMs?: number }
  | { op: 'DEL'; key: string };

/** Parses one protocol line, e.g. `SET user:1 ada EX 60`. Returns null for malformed input. */
export function parseLine(line: string): Command | null {
  const parts = line.trim().split(/\s+/);
  const [op, key, value, flag, seconds] = parts;
  if (!op || !key) return null;
  switch (op.toUpperCase()) {
    case 'GET':
      return { op: 'GET', key };
    case 'DEL':
      return { op: 'DEL', key };
    case 'SET':
      if (value === undefined) return null;
      return { op: 'SET', key, value, ttlMs: flag?.toUpperCase() === 'EX' && seconds ? Number(seconds) * 1000 : undefined };
    default:
      return null;
  }
}
