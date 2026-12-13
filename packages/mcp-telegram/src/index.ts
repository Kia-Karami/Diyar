#!/usr/bin/env node
import { pathToFileURL } from "node:url";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { registerTools } from "./tools.js";

const INSTRUCTIONS = [
  "Telegram bot tools using the official Telegram Bot API.",
  "telegram_send_message posts a real message to a real chat and requires confirm: true.",
  "Never call it unless the user explicitly asked for it and confirmed the chat_id and the exact text.",
  "telegram_get_me, telegram_get_updates, and telegram_get_chat are read-only and send nothing.",
  "The bot only sees chats and updates it has access to; it cannot read a private chat unless the user contacted the bot or added it to the group.",
].join(" ");

export function createServer(): McpServer {
  const server = new McpServer(
    { name: "diyar-telegram", version: "0.0.0" },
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
    // Never print request details: the bot token is part of the Telegram URL.
    console.error("Telegram MCP server failed to start.");
    process.exitCode = 1;
  });
}
