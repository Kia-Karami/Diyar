import { readFileSync } from "node:fs";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clearCache } from "../src/client.js";
import { createServer } from "../src/index.js";

function fixture<T>(name: string): T {
  const url = new URL(`./fixtures/${name}`, import.meta.url);
  return JSON.parse(readFileSync(url, "utf8")) as T;
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

let fetchMock: ReturnType<typeof vi.fn<typeof fetch>>;

beforeEach(() => {
  clearCache();
  fetchMock = vi.fn<typeof fetch>();
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

async function connect(): Promise<{
  client: Client;
  disconnect: () => Promise<void>;
}> {
  const server = createServer();
  const client = new Client({ name: "diyar-test", version: "0.0.0" });
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();

  await server.connect(serverTransport);
  await client.connect(clientTransport);

  return {
    client,
    disconnect: async () => {
      await client.close();
      await server.close();
    },
  };
}

function textOf(result: Awaited<ReturnType<Client["callTool"]>>): string {
  const content = result.content as Array<{ type: string; text: string }>;
  const first = content[0];
  if (first === undefined) throw new Error("tool returned no content");
  return first.text;
}

describe("diyar-ganjoor MCP server", () => {
  it("registers the four namespaced read-only tools", async () => {
    const { client, disconnect } = await connect();

    const listed = await client.listTools();
    expect(listed.tools.map((tool) => tool.name).sort()).toEqual([
      "ganjoor_get_poem",
      "ganjoor_get_poet",
      "ganjoor_list_poets",
      "ganjoor_search",
    ]);
    expect(listed.tools.every((tool) => tool.description?.includes("Read-only"))).toBe(true);

    await disconnect();
  });

  it("returns pretty-printed JSON for the poet list", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(fixture("poets.json")));
    const { client, disconnect } = await connect();

    const result = await client.callTool({ name: "ganjoor_list_poets", arguments: {} });
    const parsed = JSON.parse(textOf(result)) as {
      count: number;
      poets: Array<{ name: string }>;
      source: string;
      retrieved_at: string;
    };

    expect(parsed.count).toBe(3);
    expect(parsed.poets[0]?.name).toBe("آذر بیگدلی");
    expect(parsed.source).toContain("/api/ganjoor/poets");
    expect(Number.isNaN(Date.parse(parsed.retrieved_at))).toBe(false);
    expect(textOf(result)).toContain("\n  ");

    await disconnect();
  });

  it("returns a poet profile with categories", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(fixture("poet.json")));
    const { client, disconnect } = await connect();

    const result = await client.callTool({
      name: "ganjoor_get_poet",
      arguments: { poet_id: 2 },
    });
    const parsed = JSON.parse(textOf(result)) as {
      poet: { name: string };
      categories: Array<{ title: string }>;
    };

    expect(parsed.poet.name).toBe("حافظ شیرازی");
    expect(parsed.categories.map((category) => category.title)).toContain("غزلیات");

    await disconnect();
  });

  it("returns a poem with Persian verses", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(fixture("poem.json")));
    const { client, disconnect } = await connect();

    const result = await client.callTool({
      name: "ganjoor_get_poem",
      arguments: { poem_id: 13838 },
    });
    const parsed = JSON.parse(textOf(result)) as {
      id: number;
      verses: Array<{ text: string }>;
    };

    expect(parsed.id).toBe(13838);
    expect(parsed.verses[0]?.text).toBe("دلا‌ تا کِی همی جویی منی را");

    await disconnect();
  });

  it("returns search hits with snippets", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(fixture("search.json")));
    const { client, disconnect } = await connect();

    const result = await client.callTool({
      name: "ganjoor_search",
      arguments: { query: "عشق", page_size: 2 },
    });
    const parsed = JSON.parse(textOf(result)) as {
      results: Array<{ id: number; snippet: string }>;
    };

    expect(parsed.results[0]?.id).toBe(13838);
    expect(parsed.results[0]?.snippet).toContain("عشق");

    await disconnect();
  });

  it("returns an actionable MCP error for a 404", async () => {
    fetchMock.mockResolvedValue(new Response("", { status: 404 }));
    const { client, disconnect } = await connect();

    const result = await client.callTool({
      name: "ganjoor_get_poem",
      arguments: { poem_id: 999999999 },
    });

    expect(result.isError).toBe(true);
    expect(textOf(result)).toMatch(/^Error: Ganjoor returned 404/);
    expect(textOf(result)).toContain("ganjoor_list_poets");

    await disconnect();
  });

  it("rejects invalid tool input before calling the API", async () => {
    const { client, disconnect } = await connect();

    const result = await client.callTool({
      name: "ganjoor_get_poet",
      arguments: { poet_id: 0 },
    });

    expect(result.isError).toBe(true);
    expect(fetchMock).not.toHaveBeenCalled();

    await disconnect();
  });
});
