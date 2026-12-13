#!/usr/bin/env node
import { pathToFileURL } from "node:url";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { convertDigits, VERSION } from "@diyar/core";

export function createServer(): McpServer {
  const server = new McpServer({ name: "diyar-core", version: VERSION });

  server.registerTool(
    "fa_convert_digits",
    {
      title: "Convert Persian digits",
      description:
        "Convert Latin, Arabic-Indic, and Persian digits in a string to Persian, Arabic-Indic, or Latin form.",
      inputSchema: {
        text: z.string().describe("Text that contains digits."),
        target: z
          .enum(["persian", "arabic", "latin"])
          .default("persian")
          .describe("Output digit set."),
      },
    },
    ({ text, target }) => ({
      content: [{ type: "text", text: convertDigits(text, target) }],
    }),
  );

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
