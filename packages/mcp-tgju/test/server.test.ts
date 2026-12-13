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

const currentFixture = fixture<unknown>("current.json");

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

interface ToolResult {
  kind: string;
  unit: string;
  items: Array<{
    key: string;
    price: number;
    unit: string;
    change: number;
    derived?: boolean;
    quoted?: { unit: string };
  }>;
  missing: string[];
  source: string;
  retrieved_at: string;
}

describe("diyar-tgju MCP server", () => {
  it("registers the four namespaced read-only tools", async () => {
    const { client, disconnect } = await connect();

    const listed = await client.listTools();
    expect(listed.tools.map((tool) => tool.name).sort()).toEqual([
      "tgju_get_coins",
      "tgju_get_crypto",
      "tgju_get_currency",
      "tgju_get_gold",
    ]);

    const currencyTool = listed.tools.find((tool) => tool.name === "tgju_get_currency");
    expect(currencyTool?.description).toContain("Persian example");

    await disconnect();
  });

  it("returns a pretty-printed currency response in Toman by default", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(currentFixture));
    const { client, disconnect } = await connect();

    const result = await client.callTool({
      name: "tgju_get_currency",
      arguments: { currencies: ["USD", "EUR", "AED", "TRY"] },
    });

    expect(result.isError).toBeFalsy();
    const text = textOf(result);
    expect(text.startsWith("{\n")).toBe(true);

    const body = JSON.parse(text) as ToolResult;
    expect(body.kind).toBe("currency");
    expect(body.unit).toBe("Toman");
    expect(body.items).toHaveLength(4);
    expect(body.items[0]).toMatchObject({ key: "USD", price: 287_930, unit: "Toman" });
    expect(body.source).toContain("tgju.org");
    expect(Number.isNaN(Date.parse(body.retrieved_at))).toBe(false);

    await disconnect();
  });

  it("honours unit=rial on the currency tool", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(currentFixture));
    const { client, disconnect } = await connect();

    const result = await client.callTool({
      name: "tgju_get_currency",
      arguments: { currencies: ["USD"], unit: "rial" },
    });

    const body = JSON.parse(textOf(result)) as ToolResult;
    expect(body.unit).toBe("Rial");
    expect(body.items[0]).toMatchObject({ price: 2_879_300, unit: "Rial" });

    await disconnect();
  });

  it("returns gold items, including the derived ounce", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(currentFixture));
    const { client, disconnect } = await connect();

    const result = await client.callTool({
      name: "tgju_get_gold",
      arguments: { items: ["ounce", "gram18", "mesghal"] },
    });

    const body = JSON.parse(textOf(result)) as ToolResult;
    expect(body.kind).toBe("gold");
    expect(body.items.map((item) => item.key)).toEqual(["ounce", "gram18", "mesghal"]);
    expect(body.items[0]?.derived).toBe(true);
    expect(body.items[0]?.quoted?.unit).toBe("USD");
    expect(body.items[1]).toMatchObject({ key: "gram18", price: 25_681_500 });

    await disconnect();
  });

  it("returns coin prices", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(currentFixture));
    const { client, disconnect } = await connect();

    const result = await client.callTool({
      name: "tgju_get_coins",
      arguments: { items: ["emami", "bahar", "half", "quarter"] },
    });

    const body = JSON.parse(textOf(result)) as ToolResult;
    expect(body.kind).toBe("coin");
    expect(body.items.map((item) => item.key)).toEqual(["emami", "bahar", "half", "quarter"]);
    expect(body.items[0]?.price).toBe(258_395_000);

    await disconnect();
  });

  it("returns crypto prices", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(currentFixture));
    const { client, disconnect } = await connect();

    const result = await client.callTool({
      name: "tgju_get_crypto",
      arguments: { symbols: ["BTC", "ETH", "USDT"] },
    });

    const body = JSON.parse(textOf(result)) as ToolResult;
    expect(body.kind).toBe("crypto");
    expect(body.items[0]).toMatchObject({ key: "BTC", price: 14_088_649_900 });

    await disconnect();
  });

  it("returns partial results with a missing list", async () => {
    const feed = structuredClone(currentFixture) as {
      current: Record<string, Record<string, unknown>>;
    };
    delete feed.current["price_try"];
    fetchMock.mockResolvedValueOnce(jsonResponse(feed));
    const { client, disconnect } = await connect();

    const result = await client.callTool({
      name: "tgju_get_currency",
      arguments: { currencies: ["USD", "TRY"] },
    });

    const body = JSON.parse(textOf(result)) as ToolResult;
    expect(body.items.map((item) => item.key)).toEqual(["USD"]);
    expect(body.missing).toEqual(["TRY"]);

    await disconnect();
  });

  it("wraps unknown input in an actionable isError response", async () => {
    const { client, disconnect } = await connect();

    const result = await client.callTool({
      name: "tgju_get_currency",
      arguments: { currencies: ["XYZ"] },
    });

    expect(result.isError).toBe(true);
    expect(textOf(result)).toMatch(/^Error: /);
    expect(textOf(result)).toContain("Valid values: USD");
    expect(fetchMock).not.toHaveBeenCalled();

    await disconnect();
  });

  it("wraps rate limiting in an isError response", async () => {
    vi.useFakeTimers();
    fetchMock.mockResolvedValue(new Response("", { status: 429 }));
    const { client, disconnect } = await connect();

    const pending = client.callTool({
      name: "tgju_get_crypto",
      arguments: { symbols: ["BTC"] },
    });
    await vi.advanceTimersByTimeAsync(10_000);
    const result = await pending;

    expect(result.isError).toBe(true);
    expect(textOf(result)).toMatch(/rate-limiting/);

    await disconnect();
  });

  it("wraps a malformed feed in an isError response", async () => {
    fetchMock.mockResolvedValueOnce(
      new Response("<html>not json</html>", {
        status: 200,
        headers: { "content-type": "text/html" },
      }),
    );
    const { client, disconnect } = await connect();

    const result = await client.callTool({
      name: "tgju_get_gold",
      arguments: {},
    });

    expect(result.isError).toBe(true);
    expect(textOf(result)).toContain("non-JSON response");

    await disconnect();
  });
});
