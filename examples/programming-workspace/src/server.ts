import { createServer } from 'node:net';
import { parseLine } from './protocol';
import { Store } from './store';

const store = new Store();

export function handle(line: string): string {
  const cmd = parseLine(line);
  if (!cmd) return 'ERR malformed command';
  switch (cmd.op) {
    case 'GET':
      return store.get(cmd.key) ?? 'NIL';
    case 'SET':
      store.set(cmd.key, cmd.value, cmd.ttlMs);
      return 'OK';
    case 'DEL':
      return store.delete(cmd.key) ? '1' : '0';
  }
}

export function formatError(err: unknown): string {
  return `ERR ${err instanceof Error ? err.message : String(err)}`;
}

export function start(port = 7379): void {
  createServer((socket) => {
    socket.setEncoding('utf8');
    socket.on('data', (chunk: string) => {
      for (const line of chunk.split('\n').filter(Boolean)) {
        try {
          socket.write(`${handle(line)}\n`);
        } catch (err) {
          socket.write(`${formatError(err)}\n`);
        }
      }
    });
  }).listen(port, '127.0.0.1');
}
