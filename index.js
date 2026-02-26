import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { ListToolsRequestSchema, CallToolRequestSchema } from '@modelcontextprotocol/sdk/types.js';
import http from 'node:http';
import { randomUUID } from 'node:crypto';

const PORT = parseInt(process.env.PORT || '3001', 10);

// Spawn chrome-devtools-mcp as stdio child process
console.error('Starting chrome-devtools-mcp child process...');
const client = new Client({ name: 'chrome-devtools-bridge', version: '1.0.0' });
const stdioTransport = new StdioClientTransport({
  command: 'npx',
  args: ['-y', 'chrome-devtools-mcp@latest', '--slim', '--headless'],
  stderr: 'pipe',
});
await client.connect(stdioTransport);

const { tools } = await client.listTools();
console.error(`chrome-devtools-mcp connected: ${tools.length} tools discovered`);
for (const t of tools) console.error(`  - ${t.name}: ${t.description?.slice(0, 80)}`);

// Per-session StreamableHTTP
const sessions = new Map();

function createProxyServer() {
  const server = new Server(
    { name: 'chrome-devtools-proxy', version: '1.0.0' },
    { capabilities: { tools: {} } },
  );

  server.setRequestHandler(ListToolsRequestSchema, async () => ({ tools }));

  server.setRequestHandler(CallToolRequestSchema, async (request) => {
    const result = await client.callTool(request.params);
    return result;
  });

  return server;
}

const httpServer = http.createServer(async (req, res) => {
  const url = new URL(req.url || '/', `http://${req.headers.host}`);

  if (url.pathname === '/health') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ status: 'ok' }));
    return;
  }

  if (url.pathname !== '/mcp') {
    res.writeHead(404);
    res.end('Not found');
    return;
  }

  const sessionId = req.headers['mcp-session-id'];

  if (sessionId && sessions.has(sessionId)) {
    await sessions.get(sessionId).handleRequest(req, res);
  } else if (!sessionId && req.method === 'POST') {
    const transport = new StreamableHTTPServerTransport({
      sessionIdGenerator: () => randomUUID(),
    });
    const server = createProxyServer();
    await server.connect(transport);
    await transport.handleRequest(req, res);
    if (transport.sessionId) {
      sessions.set(transport.sessionId, transport);
      transport.onclose = () => {
        if (transport.sessionId) sessions.delete(transport.sessionId);
      };
    }
  } else if (sessionId && !sessions.has(sessionId)) {
    res.writeHead(404, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: 'Session not found' }));
  } else {
    res.writeHead(400, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: 'Invalid request' }));
  }
});

httpServer.listen(PORT, () => {
  console.error(`chrome-devtools-mcp server running on port ${PORT} at /mcp`);
});
