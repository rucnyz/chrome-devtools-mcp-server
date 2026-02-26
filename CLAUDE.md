# Chrome DevTools MCP Server

## Overview

A lightweight stdio-to-StreamableHTTP bridge that exposes [chrome-devtools-mcp](https://www.npmjs.com/package/chrome-devtools-mcp) as an HTTP MCP endpoint, accessible via ngrok.

- **Chrome DevTools MCP** (3 tools): navigate, evaluate, screenshot

## Architecture

```
Gateway / MCP Client
        │
        ▼
   ngrok tunnel
   https://chrome-devtools-mcp.ngrok.io
        │
        └── /mcp     → Chrome DevTools MCP (StreamableHTTP, multi-session)
        └── /health   → health check endpoint
        │
        ▼
   Node.js HTTP server (port 3001)
        │
        └── Bridges to: npx -y chrome-devtools-mcp@latest --slim --headless
            Spawned as stdio child process, tools discovered dynamically via MCP Client
```

## Endpoints

| Path | Transport | Tools |
|------|-----------|-------|
| `/mcp` | StreamableHTTP (SSE, stateful sessions) | 3 |
| `/health` | HTTP GET → `{"status":"ok"}` | — |

## Tools

| Tool | Description |
|------|-------------|
| `navigate` | Loads a URL in the headless browser |
| `evaluate` | Evaluates a JavaScript script |
| `screenshot` | Takes a screenshot of the current page |

## Authentication

No authentication required. The headless Chrome browser runs locally on the server.

## Running

### Start the server
```bash
cd /home/mcp/chrome-devtools-mcp-server
PORT=3001 node index.js 2>/tmp/chrome-mcp-err.log &
```

### Start ngrok
```bash
ngrok http 3001 --url=chrome-devtools-mcp.ngrok.io
```

### Verify
```bash
curl -s http://localhost:3001/health
# → {"status":"ok"}

curl -s https://chrome-devtools-mcp.ngrok.io/mcp \
  -H "Content-Type: application/json" \
  -H "Accept: application/json, text/event-stream" \
  -d '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-03-26","capabilities":{},"clientInfo":{"name":"test","version":"1.0"}}}'
```

## Gateway Configuration

No OAuth configuration needed on the gateway side.

| Service | URL |
|---------|-----|
| Chrome DevTools | `https://chrome-devtools-mcp.ngrok.io/mcp` |

## How It Works

1. On startup, spawns `npx -y chrome-devtools-mcp@latest --slim --headless` as a child process
2. Connects via MCP `Client` + `StdioClientTransport`, discovers tools dynamically
3. Creates a `Server` (raw MCP) that proxies `tools/list` and `tools/call` to the shared child process
4. Exposes as StreamableHTTP with per-session transport at `/mcp`

## Files

- `index.js` — Stdio-to-StreamableHTTP bridge server
- `package.json` — Dependencies (`@modelcontextprotocol/sdk`)
