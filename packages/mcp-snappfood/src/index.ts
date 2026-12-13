#!/usr/bin/env node
import { pathToFileURL } from "node:url";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { MockSnappfoodAdapter } from "./adapters/mock.js";
import { RealSnappfoodAdapter } from "./adapters/real.js";
import { createServer as createSnappfoodServer } from "./server.js";
import { BrowserLogin } from "./snappfood/browser-login.js";
import { SnappfoodClient } from "./snappfood/client.js";

/**
 * Picks the backend at startup. SNAPPFOOD_BACKEND=mock is the default and does
 * nothing real; SNAPPFOOD_BACKEND=real is opt-in and uses the user's own
 * Snappfood session through the experimental web adapter.
 */
export function createServer(): McpServer {
  const backend = process.env.SNAPPFOOD_BACKEND?.trim() || "mock";
  if (backend === "mock") {
    return createSnappfoodServer(new MockSnappfoodAdapter());
  }
  if (backend === "real") {
    const client = new SnappfoodClient();
    return createSnappfoodServer(new RealSnappfoodAdapter(client), {
      client,
      login: new BrowserLogin(client),
    });
  }
  throw new Error(`Unknown SNAPPFOOD_BACKEND "${backend}". Use "mock" or "real".`);
}

async function main(): Promise<void> {
  const server = createServer();
  const transport = new StdioServerTransport();
  await server.connect(transport);
  // stdout carries the MCP protocol, so logs go to stderr.
  console.error(
    `diyar-mcp-snappfood running on stdio (backend: ${process.env.SNAPPFOOD_BACKEND ?? "mock"})`,
  );
}

const entrypoint = process.argv[1];
if (entrypoint !== undefined && import.meta.url === pathToFileURL(entrypoint).href) {
  main().catch((error: unknown) => {
    console.error(error);
    process.exitCode = 1;
  });
}
