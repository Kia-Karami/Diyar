#!/usr/bin/env node
import { pathToFileURL } from "node:url";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { MockTapsiAdapter } from "./adapters/mock.js";
import { RealTapsiAdapter } from "./adapters/tapsi.js";
import { BrowserLogin } from "./tapsi/browser-login.js";
import { TapsiClient } from "./tapsi/client.js";
import { createServer as createTapsiServer } from "./server.js";

/**
 * Picks the backend at startup. TAPSI_BACKEND=mock is the default and does
 * nothing real; TAPSI_BACKEND=real is opt-in and uses the user's own session.
 */
export function createServer(): McpServer {
  const backend = process.env.TAPSI_BACKEND?.trim() || "mock";
  if (backend === "mock") {
    return createTapsiServer(new MockTapsiAdapter());
  }
  if (backend === "real") {
    const client = new TapsiClient();
    return createTapsiServer(new RealTapsiAdapter(client), {
      client,
      login: new BrowserLogin(client),
    });
  }
  throw new Error(`Unknown TAPSI_BACKEND "${backend}". Use "mock" or "real".`);
}

async function main(): Promise<void> {
  const server = createServer();
  const transport = new StdioServerTransport();
  await server.connect(transport);
  // stdout carries the MCP protocol, so logs go to stderr.
  console.error(
    `diyar-mcp-tapsi running on stdio (backend: ${process.env.TAPSI_BACKEND ?? "mock"})`,
  );
}

const entrypoint = process.argv[1];
if (entrypoint !== undefined && import.meta.url === pathToFileURL(entrypoint).href) {
  main().catch((error: unknown) => {
    console.error(error);
    process.exitCode = 1;
  });
}
