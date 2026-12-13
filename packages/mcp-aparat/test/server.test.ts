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
const videoFixture = fixture<unknown>("video.json");
const userVideosFixture = fixture<unknown>("user-videos.json");
const commentsFixture = fixture<unknown>("comments.json");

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

describe("diyar-aparat MCP server", () => {
  it("registers the four namespaced read-only tools", async () => {
    const { client, disconnect } = await connect();

    const listed = await client.listTools();
    expect(listed.tools.map((tool) => tool.name).sort()).toEqual([
      "aparat_get_comments",
      "aparat_get_video",
      "aparat_list_user_videos",
      "aparat_search_videos",
    ]);

    await disconnect();
  });

  it("returns pretty-printed JSON for a search", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(searchFixture));
    const { client, disconnect } = await connect();

    const result = await client.callTool({
      name: "aparat_search_videos",
      arguments: { query: "نمونه", page: 1 },
    });

    expect(result.isError).toBeFalsy();
    const body = JSON.parse(textOf(result)) as {
      query: string;
      videos: Array<{ id: string; views: number; url: string }>;
      has_more: boolean;
      source: string;
      retrieved_at: string;
    };
    expect(body.query).toBe("نمونه");
    expect(body.videos).toHaveLength(2);
    expect(body.videos[0]?.id).toBe("1001");
    expect(body.videos[0]?.views).toBe(1200);
    expect(body.videos[0]?.url).toBe("https://www.aparat.com/v/aaa11");
    expect(body.has_more).toBe(true);
    expect(body.source).toContain("aparat.com");
    expect(Number.isNaN(Date.parse(body.retrieved_at))).toBe(false);

    await disconnect();
  });

  it("returns video details through the tool", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(videoFixture));
    const { client, disconnect } = await connect();

    const result = await client.callTool({
      name: "aparat_get_video",
      arguments: { id_or_url: "https://www.aparat.com/v/aaa11/whatever/" },
    });

    const body = JSON.parse(textOf(result)) as {
      id: string;
      title: string;
      tags: string[];
      owner: { username: string };
      video_url: string | null;
    };
    expect(body.id).toBe("1001");
    expect(body.title).toBe("ویدیوی نمونه اول");
    expect(body.tags).toEqual(["نمونه", "تست"]);
    expect(body.owner.username).toBe("sample_user");
    expect(body.video_url).toContain("wmsAuthSign=");

    await disconnect();
  });

  it("lists channel videos through the tool", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(userVideosFixture));
    const { client, disconnect } = await connect();

    const result = await client.callTool({
      name: "aparat_list_user_videos",
      arguments: { username: "sample_user" },
    });

    const body = JSON.parse(textOf(result)) as {
      username: string;
      videos: Array<{ id: string }>;
      has_more: boolean;
    };
    expect(body.username).toBe("sample_user");
    expect(body.videos.map((video) => video.id)).toEqual(["1003", "1004"]);
    expect(body.has_more).toBe(true);

    await disconnect();
  });

  it("returns public comments through the tool", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(commentsFixture));
    const { client, disconnect } = await connect();

    const result = await client.callTool({
      name: "aparat_get_comments",
      arguments: { id_or_url: "aaa11" },
    });

    const body = JSON.parse(textOf(result)) as {
      video_hash: string;
      comments: Array<{ id: string; author_username: string }>;
      has_more: boolean;
    };
    expect(body.video_hash).toBe("aaa11");
    expect(body.comments[0]?.id).toBe("5001");
    expect(body.comments[0]?.author_username).toBe("sample_viewer");
    expect(body.has_more).toBe(true);

    await disconnect();
  });

  it("wraps API errors with an actionable message and isError", async () => {
    fetchMock.mockResolvedValue(new Response("", { status: 404 }));
    const { client, disconnect } = await connect();

    const result = await client.callTool({
      name: "aparat_get_video",
      arguments: { id_or_url: "zzzzz" },
    });

    expect(result.isError).toBe(true);
    expect(textOf(result)).toMatch(/^Error: /);
    expect(textOf(result)).toMatch(/Check the video hash/);

    await disconnect();
  });
});
