import { randomBytes, timingSafeEqual } from 'node:crypto';
import { createServer, type IncomingMessage, type Server as HttpServer } from 'node:http';
import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { CallToolRequestSchema, ListToolsRequestSchema } from '@modelcontextprotocol/sdk/types.js';
import type { AgentConfig, ToolName } from '@shared/types';
import type { DB } from '../../database/db';
import type { DisclosureLog } from '../../security/disclosure';
import type { Vault } from '../../security/vault';
import type { ProjectTools } from '../tools/projectTools';

/**
 * Local MCP server that exposes SÉANCE's read-only project tools to a Hermes Agent runtime.
 * - Binds to 127.0.0.1 only, requires a bearer token, stateless Streamable HTTP transport.
 * - A workspace is reachable only while SÉANCE has granted it to a running Hermes step (plus a short grace period),
 *   so Hermes cannot browse other workspaces. Tool permissions come from the Hermes agent's allowlist.
 */
export class HermesToolServer {
  private http: HttpServer | null = null;
  private grants = new Map<string, number>(); // workspaceId -> expiry
  private port: number | null = null;

  constructor(
    private readonly db: DB,
    private readonly tools: ProjectTools,
    private readonly vault: Vault,
    private readonly disclosures: DisclosureLog,
    private readonly hermesAgent: () => AgentConfig | null,
    private readonly rootOf: (workspaceId: string) => string | null,
  ) {}

  private token(): string {
    let t = this.vault.get('mcp:hermes-tool-server');
    if (!t) { t = randomBytes(24).toString('base64url'); this.vault.set('mcp:hermes-tool-server', t); }
    return t;
  }

  grant(workspaceId: string, ms = 30 * 60_000): void { this.grants.set(workspaceId, Date.now() + ms); }
  revoke(workspaceId: string): void { this.grants.delete(workspaceId); }

  info(): { running: boolean; url: string | null; tokenHint: string | null; hermesConfigSnippet: string | null; tools: string[] } {
    const agent = this.hermesAgent();
    const tools = (agent?.allowedTools ?? []) as string[];
    if (!this.http || !this.port) return { running: false, url: null, tokenHint: null, hermesConfigSnippet: null, tools };
    const url = `http://127.0.0.1:${this.port}/mcp`;
    const token = this.token();
    return {
      running: true, url, tokenHint: `${token.slice(0, 4)}…${token.slice(-4)}`, tools,
      hermesConfigSnippet: `# ~/.hermes/config.yaml\nmcp_servers:\n  seance:\n    url: "${url}"\n    headers:\n      Authorization: "Bearer ${token}"\n`,
    };
  }

  async start(port: number): Promise<void> {
    if (this.http) return;
    const expected = Buffer.from(`Bearer ${this.token()}`);
    this.http = createServer(async (req, res) => {
      try {
        if (!req.url?.startsWith('/mcp')) { res.writeHead(404).end(); return; }
        // Reject browser-originated requests (DNS-rebinding / CSRF defence) and unauthenticated callers.
        if (req.headers.origin) { res.writeHead(403).end('Origin not allowed'); return; }
        const host = (req.headers.host ?? '').split(':')[0];
        if (host !== '127.0.0.1' && host !== 'localhost') { res.writeHead(403).end('Host not allowed'); return; }
        const auth = Buffer.from(String(req.headers.authorization ?? ''));
        if (auth.length !== expected.length || !timingSafeEqual(auth, expected)) { res.writeHead(401).end('Unauthorized'); return; }
        if (req.method !== 'POST') { res.writeHead(405).end(); return; }
        const body = await readJson(req);
        const server = this.mcp();
        const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
        res.on('close', () => { void transport.close(); void server.close(); });
        await server.connect(transport);
        await transport.handleRequest(req, res, body);
      } catch (e) {
        if (!res.headersSent) res.writeHead(400, { 'content-type': 'application/json' }).end(JSON.stringify({ error: (e as Error).message }));
      }
    });
    await new Promise<void>((resolve, reject) => {
      this.http!.once('error', reject);
      this.http!.listen(port, '127.0.0.1', () => resolve());
    });
    this.port = port;
  }

  async stop(): Promise<void> {
    await new Promise<void>((r) => (this.http ? this.http.close(() => r()) : r()));
    this.http = null;
    this.port = null;
  }

  private mcp(): Server {
    const server = new Server({ name: 'seance', version: '0.1.0' }, { capabilities: { tools: {} } });
    server.setRequestHandler(ListToolsRequestSchema, async () => {
      const agent = this.hermesAgent();
      const specs = this.tools.specs((agent?.allowedTools ?? []) as ToolName[]);
      return {
        tools: specs.map((s) => ({
          name: s.name, description: `${s.description} (read-only, SÉANCE workspace scoped)`,
          inputSchema: { ...s.parameters, type: 'object', properties: { workspace_id: { type: 'string', description: 'SÉANCE workspace id given in your instructions' }, ...((s.parameters.properties as object) ?? {}) }, required: ['workspace_id', ...(((s.parameters.required as string[]) ?? []))], additionalProperties: false },
        })),
      };
    });
    server.setRequestHandler(CallToolRequestSchema, async (req) => {
      const agent = this.hermesAgent();
      const args = { ...(req.params.arguments ?? {}) } as Record<string, unknown>;
      const workspaceId = String(args.workspace_id ?? '');
      delete args.workspace_id;
      const expiry = this.grants.get(workspaceId);
      if (!agent || !agent.enabled) return { isError: true, content: [{ type: 'text', text: 'Hermes is not enabled in SÉANCE.' }] };
      if (!expiry || expiry < Date.now()) return { isError: true, content: [{ type: 'text', text: 'This workspace has not been shared with Hermes for the current task.' }] };
      try {
        const r = await this.tools.run({ workspaceId, root: this.rootOf(workspaceId), agent, external: true, executionId: null }, req.params.name, args);
        this.disclosures.record({ workspaceId, recipientType: 'mcp', recipientId: 'hermes-tool-server', recipientName: 'Hermes via SÉANCE MCP', local: true, summary: `Tool ${req.params.name}`, files: [...new Set(r.refs.map((x) => x.relPath))], bytes: r.output.length });
        return { content: [{ type: 'text', text: r.output }] };
      } catch (e) {
        return { isError: true, content: [{ type: 'text', text: (e as Error).message }] };
      }
    });
    return server;
  }
}

function readJson(req: IncomingMessage): Promise<unknown> {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks: Buffer[] = [];
    req.on('data', (c: Buffer) => { size += c.length; if (size > 1_000_000) { reject(new Error('Body too large')); req.destroy(); } else chunks.push(c); });
    req.on('end', () => { try { resolve(chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : undefined); } catch (e) { reject(e); } });
    req.on('error', reject);
  });
}
