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

const searchFixture = fixture<unknown>("search.json");
const productFixture = fixture<unknown>("product.json");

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

describe("diyar-digikala MCP server", () => {
  it("registers the four namespaced read-only tools", async () => {
    const { client, disconnect } = await connect();

    const listed = await client.listTools();
    expect(listed.tools.map((tool) => tool.name).sort()).toEqual([
      "digikala_get_price",
      "digikala_get_product",
      "digikala_get_suggestions",
      "digikala_search_products",
    ]);

    await disconnect();
  });

  it("returns pretty-printed JSON for a search", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(searchFixture));
    const { client, disconnect } = await connect();

    const result = await client.callTool({
      name: "digikala_search_products",
      arguments: { query: "گوشی سامسونگ", page: 1, sort: "price_asc" },
    });

    expect(result.isError).toBeFalsy();
    const body = JSON.parse(textOf(result)) as {
      query: string;
      sort: string;
      products: Array<{ id: number; price: { toman: number } }>;
      source: string;
      retrieved_at: string;
    };
    expect(body.query).toBe("گوشی سامسونگ");
    expect(body.sort).toBe("price_asc");
    expect(body.products).toHaveLength(2);
    expect(body.products[0]?.price.toman).toBe(42941200);
    expect(body.source).toContain("api.digikala.com");
    expect(Number.isNaN(Date.parse(body.retrieved_at))).toBe(false);

    const called = new URL(String(fetchMock.mock.calls[0]?.[0]));
    expect(called.searchParams.get("sort")).toBe("20");

    await disconnect();
  });

  it("returns product details through the tool", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(productFixture));
    const { client, disconnect } = await connect();

    const result = await client.callTool({
      name: "digikala_get_product",
      arguments: {
        id_or_url: "https://www.digikala.com/product/dkp-17986495/anything/",
      },
    });

    const body = JSON.parse(textOf(result)) as {
      id: number;
      brand: string;
      price: { toman: number };
      key_specs: unknown[];
    };
    expect(body.id).toBe(17986495);
    expect(body.brand).toBe("اپل");
    expect(body.price.toman).toBe(353710000);
    expect(body.key_specs.length).toBeGreaterThan(0);

    await disconnect();
  });

  it("wraps API errors with an actionable message and isError", async () => {
    fetchMock.mockResolvedValue(new Response("", { status: 404 }));
    const { client, disconnect } = await connect();

    const result = await client.callTool({
      name: "digikala_get_price",
      arguments: { id_or_url: "999999999" },
    });

    expect(result.isError).toBe(true);
    expect(textOf(result)).toMatch(/^Error: /);
    expect(textOf(result)).toMatch(/Check the numeric product id/);

    await disconnect();
  });
});
