import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { describe, expect, it } from "vitest";
import { createServer } from "../src/index.js";

describe("mcp-core", () => {
  it("lists the digit tool and converts a value", async () => {
    const server = createServer();
    const client = new Client({ name: "diyar-test", version: "0.0.0" });
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();

    await server.connect(serverTransport);
    await client.connect(clientTransport);

    const listed = await client.listTools();
    expect(listed.tools.map((tool) => tool.name)).toContain("fa_convert_digits");

    const result = await client.callTool({
      name: "fa_convert_digits",
      arguments: { text: "2026", target: "persian" },
    });
    expect(result.content).toEqual([{ type: "text", text: "۲۰۲۶" }]);

    await client.close();
    await server.close();
  });
});
