#!/usr/bin/env node
import { pathToFileURL } from "node:url";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { registerZarinpalTools } from "./tools.js";

const INSTRUCTIONS = [
  "Zarinpal is an Iranian payment gateway. This server creates payment links and verifies payments; it never moves money by itself.",
  "Amounts in tool inputs are Toman. The server converts them to Rial (x10) for Zarinpal and returns both values.",
  "To verify, the user must explicitly ask about a specific payment. Call zarinpal_verify_payment only with confirm: true and the exact authority and amount_toman used to create it; a mismatch fails with code -50.",
  "Never ask for card numbers, CVV2, passwords, or OTPs. The buyer pays on Zarinpal's own page.",
].join(" ");

export function createServer(): McpServer {
  const server = new McpServer(
    { name: "diyar-zarinpal", version: "0.0.0" },
    { instructions: INSTRUCTIONS },
  );

  registerZarinpalTools(server);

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
    // Never print request details: the merchant ID lives in the request body.
    console.error("Zarinpal MCP server failed to start.");
    process.exitCode = 1;
  });
}
