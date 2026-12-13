#!/usr/bin/env node
import { pathToFileURL } from "node:url";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { registerTools } from "./tools.js";

const INSTRUCTIONS = [
  "Rubika and Eitaa bot messaging tools.",
  "messenger_send_message posts a real message to a real chat and requires confirm: true.",
  "Never call it unless the user explicitly asked for it and confirmed the provider, the exact chat_id, and the exact text.",
  "messenger_get_me and messenger_get_updates are read-only and send nothing.",
  "Eitaa's official bot API has no getUpdates method; messenger_get_updates is available for Rubika only.",
  "Tokens come from RUBIKA_BOT_TOKEN and EITAA_BOT_TOKEN. A tool errors clearly if the selected provider's token is missing.",
  "Tokens are part of the request URL and are redacted from errors. Message text is never logged or echoed.",
].join(" ");

export function createServer(): McpServer {
  const server = new McpServer(
    { name: "diyar-rubika-eitaa", version: "0.0.0" },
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
    // Never print request details: both bot tokens are part of the URL path.
    console.error("Rubika/Eitaa MCP server failed to start.");
    process.exitCode = 1;
  });
}
