// Mock HTTP servers shared by unit and end-to-end tests. No native imports, so it runs under any Node ABI.
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';

export interface MockServer { url: string; close: () => Promise<void>; requests: Array<{ method: string; url: string; body: unknown; headers: IncomingMessage['headers'] }> }

export async function mockServer(handler: (req: IncomingMessage, body: unknown, res: ServerResponse) => void | Promise<void>): Promise<MockServer> {
  const requests: MockServer['requests'] = [];
  const server = createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on('data', (c: Buffer) => chunks.push(c));
    req.on('end', () => {
      let body: unknown = undefined;
      const raw = Buffer.concat(chunks).toString();
      try { body = raw ? JSON.parse(raw) : undefined; } catch { body = raw; }
      requests.push({ method: req.method ?? '', url: req.url ?? '', body, headers: req.headers });
      void handler(req, body, res);
    });
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', () => r()));
  const port = (server.address() as AddressInfo).port;
  return { url: `http://127.0.0.1:${port}`, requests, close: () => new Promise((r) => { server.closeAllConnections(); server.close(() => r()); }) };
}

/** A tiny OpenAI-compatible server. `reply` decides the assistant text from the request. */
export async function mockOpenAI(reply: (body: { messages: Array<{ role: string; content: string }>; tools?: unknown[] }) => string | { toolCall: { name: string; arguments: string } }): Promise<MockServer> {
  return mockServer((req, body, res) => {
    if (req.url?.endsWith('/models')) {
      res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ data: [{ id: 'mock-model' }] }));
      return;
    }
    if (req.url?.endsWith('/chat/completions')) {
      const b = body as { messages: Array<{ role: string; content: string }>; tools?: unknown[] };
      const out = reply(b);
      res.writeHead(200, { 'content-type': 'text/event-stream' });
      if (typeof out === 'string') {
        for (const piece of out.match(/.{1,12}/gs) ?? []) res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: piece } }] })}\n\n`);
        res.write(`data: ${JSON.stringify({ choices: [{ delta: {}, finish_reason: 'stop' }] })}\n\n`);
      } else {
        res.write(`data: ${JSON.stringify({ choices: [{ delta: { tool_calls: [{ index: 0, id: 'call_1', function: { name: out.toolCall.name, arguments: out.toolCall.arguments } }] } }] })}\n\n`);
        res.write(`data: ${JSON.stringify({ choices: [{ delta: {}, finish_reason: 'tool_calls' }] })}\n\n`);
      }
      res.write(`data: ${JSON.stringify({ choices: [], usage: { prompt_tokens: 100, completion_tokens: 20 } })}\n\n`);
      res.end('data: [DONE]\n\n');
      return;
    }
    res.writeHead(404).end();
  });
}
