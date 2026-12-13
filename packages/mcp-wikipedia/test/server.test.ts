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
const summaryFixture = fixture<unknown>("summary.json");
const pageFixture = fixture<unknown>("page.json");
const sectionsFixture = fixture<unknown>("sections.json");
const relatedResolveFixture = fixture<unknown>("related-resolve.json");
const relatedFixture = fixture<unknown>("related.json");
const summaryMissingFixture = fixture<unknown>("summary-missing.json");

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

describe("diyar-wikipedia MCP server", () => {
  it("registers the four namespaced read-only tools", async () => {
    const { client, disconnect } = await connect();

    const listed = await client.listTools();
    expect(listed.tools.map((tool) => tool.name).sort()).toEqual([
      "wikipedia_get_page",
      "wikipedia_related",
      "wikipedia_search",
      "wikipedia_summary",
    ]);

    await disconnect();
  });

  it("returns search results through the tool", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(searchFixture));
    const { client, disconnect } = await connect();

    const result = await client.callTool({
      name: "wikipedia_search",
      arguments: { query: "ایران", limit: 2 },
    });

    expect(result.isError).toBeFalsy();
    const body = JSON.parse(textOf(result)) as {
      query: string;
      results: Array<{ title: string; pageid: number; snippet: string; url: string }>;
      source: string;
      retrieved_at: string;
    };
    expect(body.query).toBe("ایران");
    expect(body.results).toHaveLength(2);
    expect(body.results[0]?.title).toBe("ایران");
    expect(body.results[0]?.pageid).toBe(163930);
    expect(body.results[0]?.snippet).not.toContain("<span");
    expect(body.source).toContain("fa.wikipedia.org");
    expect(Number.isNaN(Date.parse(body.retrieved_at))).toBe(false);

    await disconnect();
  });

  it("returns a summary through the tool", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(summaryFixture));
    const { client, disconnect } = await connect();

    const result = await client.callTool({
      name: "wikipedia_summary",
      arguments: { title: "حافظ" },
    });

    const body = JSON.parse(textOf(result)) as {
      title: string;
      description: string;
      thumbnail: { url: string };
      page_url: string;
    };
    expect(body.title).toBe("حافظ");
    expect(body.description).toBe("شاعر و عارف ایرانی");
    expect(body.thumbnail.url).toContain("thumb.wikimedia.org");
    expect(body.page_url).toContain("https://fa.wikipedia.org/wiki/");

    await disconnect();
  });

  it("returns a page with sections and categories through the tool", async () => {
    fetchMock
      .mockResolvedValueOnce(jsonResponse(pageFixture))
      .mockResolvedValueOnce(jsonResponse(sectionsFixture));
    const { client, disconnect } = await connect();

    const result = await client.callTool({
      name: "wikipedia_get_page",
      arguments: { title: "حافظ", max_extract_chars: 600 },
    });

    const body = JSON.parse(textOf(result)) as {
      title: string;
      extract: string;
      extract_truncated: boolean;
      sections: Array<{ title: string }>;
      categories: string[];
      last_modified: string;
    };
    expect(body.title).toBe("حافظ");
    expect(body.extract).toHaveLength(600);
    expect(body.extract_truncated).toBe(true);
    expect(body.sections).toHaveLength(5);
    expect(body.sections[0]?.title).toBe("زمینهٔ تاریخی");
    expect(body.categories[0]).toBe("اهالی شیراز");
    expect(body.last_modified).toBe("2026-11-25T13:27:21Z");

    await disconnect();
  });

  it("returns related pages through the tool", async () => {
    fetchMock
      .mockResolvedValueOnce(jsonResponse(relatedResolveFixture))
      .mockResolvedValueOnce(jsonResponse(relatedFixture));
    const { client, disconnect } = await connect();

    const result = await client.callTool({
      name: "wikipedia_related",
      arguments: { title: "حافظ", limit: 3 },
    });

    const body = JSON.parse(textOf(result)) as {
      title: string;
      results: Array<{ title: string; pageid: number }>;
      source: string;
    };
    expect(body.title).toBe("حافظ");
    expect(body.results).toHaveLength(3);
    expect(body.results[0]?.title).toBe("صبح است ساقیا قدحی پرشراب کن");
    expect(body.source).toContain("fa.wikipedia.org");

    await disconnect();
  });

  it("wraps a 404 in an actionable isError result", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(summaryMissingFixture, 404));
    const { client, disconnect } = await connect();

    const result = await client.callTool({
      name: "wikipedia_summary",
      arguments: { title: "صفحه‌ای که وجود ندارد" },
    });

    expect(result.isError).toBe(true);
    expect(textOf(result)).toMatch(/^Error: /);
    expect(textOf(result)).toMatch(/wikipedia_search/);

    await disconnect();
  });

  it("wraps malformed JSON in an isError result", async () => {
    fetchMock.mockResolvedValueOnce(
      new Response("<html>not json</html>", {
        status: 200,
        headers: { "content-type": "text/html" },
      }),
    );
    const { client, disconnect } = await connect();

    const result = await client.callTool({
      name: "wikipedia_search",
      arguments: { query: "ایران" },
    });

    expect(result.isError).toBe(true);
    expect(textOf(result)).toMatch(/^Error: /);
    expect(textOf(result)).toMatch(/non-JSON response/);

    await disconnect();
  });
});
