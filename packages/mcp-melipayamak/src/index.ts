#!/usr/bin/env node
import { pathToFileURL } from "node:url";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { registerTools } from "./tools.js";

const INSTRUCTIONS = [
  "Melipayamak SMS tools for Iran.",
  "melipayamak_send_sms and melipayamak_send_otp send real, paid messages to real people.",
  "Never call either sending tool unless the user explicitly asked for it and confirmed the recipients, the exact text, and the sender line.",
  "Both sending tools require confirm: true; treat that argument as the user's recorded agreement, not a formality.",
  "melipayamak_send_otp sends to exactly one recipient; Melipayamak generates the code and the tool returns it as `code` so the calling system can verify the user. Do not print that code to the user.",
  "melipayamak_message_status and melipayamak_account_credit are read-only and send nothing.",
  "Credit and SMS costs are in Rials; 1 Toman = 10 Rials.",
].join(" ");

export function createServer(): McpServer {
  const server = new McpServer(
    { name: "diyar-melipayamak", version: "0.0.0" },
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
    // Never print request details: the API key is part of the Melipayamak URL.
    console.error("Melipayamak MCP server failed to start.");
    process.exitCode = 1;
  });
}
