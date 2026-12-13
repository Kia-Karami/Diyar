#!/usr/bin/env node
import { pathToFileURL } from "node:url";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { registerTools } from "./tools.js";

export function createServer(): McpServer {
  const server = new McpServer(
    { name: "diyar-neshan", version: "0.0.0" },
    {
      instructions:
        "Read-only Neshan maps tools for Iran: geocoding, reverse geocoding, routing, distance matrix, and place search. Set NESHAN_API_KEY. No tool writes data or performs account actions.",
    },
  );
  registerTools(server);
  return server;
}

async function main(): Promise<void> {
  const server = createServer();
  const transport = new StdioServerTransport();
  await server.connect(transport);
}

const entrypoint = process.argv[1];
if (entrypoint !== undefined && import.meta.url === pathToFileURL(entrypoint).href) {
  main().catch((error: unknown) => {
    console.error(error);
    process.exitCode = 1;
  });
}
