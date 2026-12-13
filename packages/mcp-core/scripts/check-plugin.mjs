import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const pluginDir = join(root, "plugins", "diyar");
const { mcpServers } = JSON.parse(readFileSync(join(pluginDir, ".mcp.json"), "utf8"));

let failed = false;

for (const [name, config] of Object.entries(mcpServers)) {
  const args = config.args.map((arg) => arg.replace("${CLAUDE_PLUGIN_ROOT}", pluginDir));
  const client = new Client({ name: "diyar-plugin-check", version: "0.0.0" });

  try {
    await client.connect(
      new StdioClientTransport({
        command: config.command,
        args,
        env: { ...process.env, ...(config.env ?? {}) },
      }),
    );
    const { tools } = await client.listTools();
    if (tools.length === 0) throw new Error("no tools");
    console.log(`${name}: ${tools.length} tools`);
  } catch (error) {
    failed = true;
    console.error(`${name}: FAILED — ${error instanceof Error ? error.message : String(error)}`);
  } finally {
    await client.close().catch(() => {});
  }
}

if (failed) process.exitCode = 1;
