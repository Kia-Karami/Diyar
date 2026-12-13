#!/usr/bin/env node
import { pathToFileURL } from "node:url";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { registerTools } from "./tools.js";

const INSTRUCTIONS = [
  "Pushe and Chabok push notification tools for Iran.",
  "push_send_notification sends a real push notification to real devices and cannot be undone.",
  "Only call it after the user explicitly asked for it and confirmed the provider, the exact title and body, and the audience.",
  "Without target, the notification is broadcast to all users of the configured app; say that before asking for confirmation.",
  "The sending tool requires confirm: true; treat it as the user's recorded agreement, not a formality.",
  "push_provider_info and push_validate_token are read-only and send nothing.",
].join(" ");

export function createServer(): McpServer {
  const server = new McpServer(
    { name: "diyar-push", version: "0.0.0" },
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
    // Never print request details: Chabok puts its token in the query string.
    console.error("Push MCP server failed to start.");
    process.exitCode = 1;
  });
}
