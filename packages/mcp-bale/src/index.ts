#!/usr/bin/env node
import { pathToFileURL } from "node:url";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { registerTools } from "./tools.js";

const INSTRUCTIONS = [
  "Bale messenger bot tools for Iran.",
  "bale_send_message posts a real message to a real Bale chat and requires confirm: true.",
  "Never call bale_send_message unless the user explicitly asked for it and confirmed the chat and the exact text.",
  "bale_get_me and bale_get_updates are read-only and send nothing; bale_get_updates with an offset acknowledges older updates.",
  "Auth uses the BALE_BOT_TOKEN environment variable. The token is part of the request URL path and is redacted from errors.",
  "This server uses the live Bale bot API at https://tapi.bale.ai; there is no mock backend.",
].join(" ");

export function createServer(): McpServer {
  const server = new McpServer(
    { name: "diyar-bale", version: "0.0.0" },
    { instructions: INSTRUCTIONS },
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
  main().catch(() => {
    // Never print request details: the bot token is part of the Bale URL.
    console.error("Bale MCP server failed to start.");
    process.exitCode = 1;
  });
}
