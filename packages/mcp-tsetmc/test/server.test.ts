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

const FOLD_ID = "46348559193224090";

const searchFixture = fixture<unknown>("search.json");
const quoteFixture = fixture<unknown>("quote.json");
const foldIdentityFixture = fixture<unknown>("identity-fold.json");
const toskaIdentityFixture = fixture<unknown>("identity-toska.json");
const overviewTseFixture = fixture<unknown>("market-overview-tse.json");
const overviewIfbFixture = fixture<unknown>("market-overview-ifb.json");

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

function route(url: string): Response {
  if (url.includes("/api/Instrument/GetInstrumentSearch/")) return jsonResponse(searchFixture);
  if (url.includes("/api/Instrument/GetInstrumentIdentity/")) {
    return jsonResponse(
      url.includes("56871139881800017") ? toskaIdentityFixture : foldIdentityFixture,
    );
  }
  if (url.includes("/api/ClosingPrice/GetClosingPriceInfo/")) return jsonResponse(quoteFixture);
  if (url.endsWith("/1")) return jsonResponse(overviewTseFixture);
  if (url.endsWith("/2")) return jsonResponse(overviewIfbFixture);
  return new Response("", { status: 404 });
}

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

describe("diyar-tsetmc MCP server", () => {
  it("registers the four namespaced read-only tools", async () => {
    const { client, disconnect } = await connect();

    const listed = await client.listTools();
    expect(listed.tools.map((tool) => tool.name).sort()).toEqual([
      "tsetmc_get_history",
      "tsetmc_get_quote",
      "tsetmc_market_overview",
      "tsetmc_search_symbol",
    ]);

    await disconnect();
  });

  it("returns pretty-printed JSON for a symbol search", async () => {
    fetchMock.mockImplementation((input) => Promise.resolve(route(String(input))));
    const { client, disconnect } = await connect();

    const result = await client.callTool({
      name: "tsetmc_search_symbol",
      arguments: { query: "فولاد", limit: 1 },
    });

    expect(result.isError).toBeFalsy();
    const body = JSON.parse(textOf(result)) as {
      query: string;
      count: number;
      symbols: Array<{ id: string; ticker: string; isin: string }>;
      source: string;
      retrieved_at: string;
    };
    expect(body.query).toBe("فولاد");
    expect(body.count).toBe(1);
    expect(body.symbols[0]).toMatchObject({
      id: FOLD_ID,
      ticker: "فولاد",
      isin: "IRO1FOLD0009",
    });
    expect(body.source).toContain("cdn.tsetmc.com");
    expect(Number.isNaN(Date.parse(body.retrieved_at))).toBe(false);

    await disconnect();
  });

  it("returns a quote through the tool", async () => {
    fetchMock.mockImplementation((input) => Promise.resolve(route(String(input))));
    const { client, disconnect } = await connect();

    const result = await client.callTool({
      name: "tsetmc_get_quote",
      arguments: { symbol_or_id: FOLD_ID },
    });

    const body = JSON.parse(textOf(result)) as {
      id: string;
      last_price: number;
      market_state: string;
      currency: string;
    };
    expect(body.id).toBe(FOLD_ID);
    expect(body.last_price).toBe(5980);
    expect(body.market_state).toBe("مجاز");
    expect(body.currency).toBe("IRR");

    await disconnect();
  });

  it("returns the market overview through the tool", async () => {
    fetchMock.mockImplementation((input) => Promise.resolve(route(String(input))));
    const { client, disconnect } = await connect();

    const result = await client.callTool({
      name: "tsetmc_market_overview",
      arguments: {},
    });

    const body = JSON.parse(textOf(result)) as {
      markets: Array<{ market: string; index_last_value: number }>;
    };
    expect(body.markets).toHaveLength(2);
    expect(body.markets[0]?.market).toBe("بورس");
    expect(body.markets[1]?.market).toBe("فرابورس");

    await disconnect();
  });

  it("wraps API errors with an actionable message and isError", async () => {
    fetchMock.mockImplementation(() => Promise.resolve(new Response("", { status: 404 })));
    const { client, disconnect } = await connect();

    const result = await client.callTool({
      name: "tsetmc_get_quote",
      arguments: { symbol_or_id: FOLD_ID },
    });

    expect(result.isError).toBe(true);
    expect(textOf(result)).toMatch(/^Error: /);
    expect(textOf(result)).toMatch(/tsetmc_search_symbol/);

    await disconnect();
  });
});
