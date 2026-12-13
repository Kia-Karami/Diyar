import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clearCache, redactSecrets } from "../src/client.js";
import { createServer } from "../src/index.js";

const BOT_TOKEN = "123456789:TEST_SECRET_TOKEN_abcdefghijklmnopqrstuv";
const CHAT_ID = 987654321;

const GET_ME_RESPONSE = {
  ok: true,
  result: {
    id: 123456789,
    is_bot: true,
    first_name: "Diyar",
    username: "diyar_test_bot",
    can_join_groups: true,
    can_read_all_group_messages: false,
    supports_inline_queries: false,
  },
};

const SEND_RESPONSE = {
  ok: true,
  result: {
    message_id: 55,
    from: { id: 123456789, is_bot: true, first_name: "Diyar" },
    chat: { id: CHAT_ID, type: "private", first_name: "Test" },
    date: 1735689600,
    text: "سلام",
  },
};

const UPDATES_RESPONSE = {
  ok: true,
  result: [
    {
      update_id: 1001,
      message: {
        message_id: 1,
        chat: { id: CHAT_ID, type: "private" },
        date: 1735689600,
        text: "سلام",
      },
    },
    {
      update_id: 1002,
      message: {
        message_id: 2,
        chat: { id: CHAT_ID, type: "private" },
        date: 1735689601,
        text: "خوبی؟",
      },
    },
  ],
};

type FetchMock = ReturnType<typeof vi.fn>;

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function stubFetch(response: Response): FetchMock {
  const fetchMock = vi.fn(async () => response);
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

function stubFetchError(error: Error): FetchMock {
  const fetchMock = vi.fn(async () => {
    throw error;
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

function textOf(result: unknown): string {
  const value = result as {
    content: Array<{ type: string; text?: string }>;
    isError?: boolean;
  };
  return value.content.map((block) => block.text ?? "").join("\n");
}

function jsonOf(result: unknown): Record<string, unknown> {
  return JSON.parse(textOf(result)) as Record<string, unknown>;
}

function firstCall(fetchMock: FetchMock): [string, RequestInit | undefined] {
  const call = fetchMock.mock.calls[0] as [string, RequestInit | undefined] | undefined;
  if (call === undefined) {
    throw new Error("fetch was not called");
  }
  return call;
}

async function withClient(run: (client: Client) => Promise<void>): Promise<void> {
  const server = createServer();
  const client = new Client({ name: "diyar-bale-test", version: "0.0.0" });
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();

  await server.connect(serverTransport);
  await client.connect(clientTransport);

  try {
    await run(client);
  } finally {
    await client.close();
    await server.close();
  }
}

beforeEach(() => {
  clearCache();
  vi.stubEnv("BALE_BOT_TOKEN", BOT_TOKEN);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("mcp-bale", () => {
  it("lists the three Bale tools", async () => {
    await withClient(async (client) => {
      const listed = await client.listTools();
      expect(listed.tools.map((tool) => tool.name).sort()).toEqual([
        "bale_get_me",
        "bale_get_updates",
        "bale_send_message",
      ]);
    });
  });

  it("sends a message and omits the message text from the result", async () => {
    const fetchMock = stubFetch(jsonResponse(SEND_RESPONSE));

    await withClient(async (client) => {
      const result = await client.callTool({
        name: "bale_send_message",
        arguments: {
          chat_id: CHAT_ID,
          text: "سلام",
          parse_mode: "Markdown",
          confirm: true,
        },
      });

      expect(result.isError).toBeFalsy();
      const data = jsonOf(result);
      expect(data.sent).toBe(true);
      expect(data.source).toBe("bale-api");
      expect(typeof data.retrieved_at).toBe("string");

      const message = data.message as Record<string, unknown>;
      expect(message.message_id).toBe(55);
      expect(message.chat_id).toBe(CHAT_ID);
      expect(message.chat_type).toBe("private");
      expect(message.date).toBe(1735689600);
      expect(message.date_iso).toBe("2025-01-01T00:00:00.000Z");
      expect(message.text).toBeUndefined();
      expect(textOf(result)).not.toContain("سلام");
    });

    const [url, init] = firstCall(fetchMock);
    const parsedUrl = new URL(url);
    expect(parsedUrl.origin).toBe("https://tapi.bale.ai");
    expect(parsedUrl.pathname).toBe(`/bot${BOT_TOKEN}/sendMessage`);
    expect(init?.method).toBe("POST");

    const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
    expect(body.chat_id).toBe(CHAT_ID);
    expect(body.text).toBe("سلام");
    expect(body.parse_mode).toBe("Markdown");

    const headers = init?.headers as Record<string, string>;
    expect(headers["User-Agent"]).toContain("diyar-mcp/bale");
    expect(headers["Content-Type"]).toBe("application/json");
  });

  it("requires confirm: true before sending", async () => {
    const fetchMock = stubFetch(jsonResponse(SEND_RESPONSE));

    await withClient(async (client) => {
      const result = await client.callTool({
        name: "bale_send_message",
        arguments: { chat_id: CHAT_ID, text: "سلام" },
      });

      expect(result.isError).toBe(true);
      expect(textOf(result)).toMatch(/confirm/i);
    });

    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("rejects text longer than 4096 characters before calling fetch", async () => {
    const fetchMock = stubFetch(jsonResponse(SEND_RESPONSE));

    await withClient(async (client) => {
      const result = await client.callTool({
        name: "bale_send_message",
        arguments: { chat_id: CHAT_ID, text: "x".repeat(4097), confirm: true },
      });

      expect(result.isError).toBe(true);
      expect(textOf(result)).toMatch(/4096/);
    });

    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("reads the bot profile from getMe", async () => {
    const fetchMock = stubFetch(jsonResponse(GET_ME_RESPONSE));

    await withClient(async (client) => {
      const result = await client.callTool({ name: "bale_get_me", arguments: {} });

      expect(result.isError).toBeFalsy();
      const data = jsonOf(result);
      expect(data.source).toBe("bale-api");
      expect(data.cached).toBe(false);
      expect(typeof data.retrieved_at).toBe("string");

      const bot = data.bot as Record<string, unknown>;
      expect(bot.id).toBe(123456789);
      expect(bot.username).toBe("diyar_test_bot");
      expect(bot.is_bot).toBe(true);
    });

    const [url, init] = firstCall(fetchMock);
    expect(new URL(url).pathname).toBe(`/bot${BOT_TOKEN}/getMe`);
    expect(init?.method).toBe("GET");
    expect(init?.body).toBeUndefined();
  });

  it("caches getMe briefly", async () => {
    const fetchMock = stubFetch(jsonResponse(GET_ME_RESPONSE));

    await withClient(async (client) => {
      const first = await client.callTool({ name: "bale_get_me", arguments: {} });
      const second = await client.callTool({ name: "bale_get_me", arguments: {} });

      expect(jsonOf(first).cached).toBe(false);
      expect(jsonOf(second).cached).toBe(true);
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("reads updates with offset, limit, and timeout, and returns next_offset", async () => {
    const fetchMock = stubFetch(jsonResponse(UPDATES_RESPONSE));

    await withClient(async (client) => {
      const result = await client.callTool({
        name: "bale_get_updates",
        arguments: { offset: 1000, limit: 10, timeout: 5 },
      });

      expect(result.isError).toBeFalsy();
      const data = jsonOf(result);
      expect(data.count).toBe(2);
      expect(data.next_offset).toBe(1003);
      expect((data.updates as unknown[]).length).toBe(2);
      expect(data.source).toBe("bale-api");
    });

    const [url, init] = firstCall(fetchMock);
    const parsedUrl = new URL(url);
    expect(parsedUrl.pathname).toBe(`/bot${BOT_TOKEN}/getUpdates`);
    expect(parsedUrl.searchParams.get("offset")).toBe("1000");
    expect(parsedUrl.searchParams.get("limit")).toBe("10");
    expect(parsedUrl.searchParams.get("timeout")).toBe("5");
    expect(init?.method).toBe("GET");
  });

  it("returns next_offset null when there are no updates", async () => {
    stubFetch(jsonResponse({ ok: true, result: [] }));

    await withClient(async (client) => {
      const result = await client.callTool({ name: "bale_get_updates", arguments: {} });

      expect(result.isError).toBeFalsy();
      const data = jsonOf(result);
      expect(data.count).toBe(0);
      expect(data.next_offset).toBeNull();
    });
  });

  it("returns an actionable error when BALE_BOT_TOKEN is missing, without calling fetch", async () => {
    vi.stubEnv("BALE_BOT_TOKEN", "");
    const fetchMock = stubFetch(jsonResponse(GET_ME_RESPONSE));

    await withClient(async (client) => {
      const result = await client.callTool({ name: "bale_get_me", arguments: {} });

      expect(result.isError).toBe(true);
      const text = textOf(result);
      expect(text).toContain("BALE_BOT_TOKEN");
      expect(text).toContain("@botfather");
      expect(text).toContain("docs.bale.ai");
    });

    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("turns a 401 into an invalid-token error without leaking the token", async () => {
    const fetchMock = stubFetch(
      jsonResponse({ ok: false, error_code: 401, description: "Unauthorized" }, 401),
    );

    await withClient(async (client) => {
      const result = await client.callTool({ name: "bale_get_me", arguments: {} });

      expect(result.isError).toBe(true);
      const text = textOf(result);
      expect(text).toContain("BALE_BOT_TOKEN");
      expect(text).toContain("401");
      expect(text).not.toContain(BOT_TOKEN);
    });

    // GET auth failures are not retried.
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("turns a 403 into an actionable chat-permission error", async () => {
    const fetchMock = stubFetch(
      jsonResponse(
        {
          ok: false,
          error_code: 403,
          description: "Forbidden: bot was blocked by the user",
        },
        403,
      ),
    );

    await withClient(async (client) => {
      const result = await client.callTool({
        name: "bale_send_message",
        arguments: { chat_id: CHAT_ID, text: "سلام", confirm: true },
      });

      expect(result.isError).toBe(true);
      const text = textOf(result);
      expect(text).toMatch(/blocked|start the bot|add it to the chat/i);
      expect(text).not.toContain(BOT_TOKEN);
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("reports a 429 with retry_after and does not retry a send", async () => {
    const fetchMock = stubFetch(
      jsonResponse(
        {
          ok: false,
          error_code: 429,
          description: "Too Many Requests: retry after 7",
          parameters: { retry_after: 7 },
        },
        429,
      ),
    );

    await withClient(async (client) => {
      const result = await client.callTool({
        name: "bale_send_message",
        arguments: { chat_id: CHAT_ID, text: "سلام", confirm: true },
      });

      expect(result.isError).toBe(true);
      const text = textOf(result);
      expect(text).toContain("429");
      expect(text).toContain("7 seconds");
      expect(text).toContain("not sent");
      expect(text).not.toContain(BOT_TOKEN);
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("reports malformed JSON without crashing", async () => {
    stubFetch(
      new Response("<html>bad gateway</html>", {
        status: 200,
        headers: { "content-type": "text/html" },
      }),
    );

    await withClient(async (client) => {
      const result = await client.callTool({ name: "bale_get_me", arguments: {} });

      expect(result.isError).toBe(true);
      expect(textOf(result)).toMatch(/non-JSON/i);
    });
  });

  it("does not retry a send after a network error", async () => {
    const fetchMock = stubFetchError(new Error("socket hang up"));

    await withClient(async (client) => {
      const result = await client.callTool({
        name: "bale_send_message",
        arguments: { chat_id: CHAT_ID, text: "سلام", confirm: true },
      });

      expect(result.isError).toBe(true);
      const text = textOf(result);
      expect(text).toMatch(/may or may not have been sent/i);
      expect(text).not.toContain(BOT_TOKEN);
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("does not retry a send after a 5xx", async () => {
    const fetchMock = stubFetch(jsonResponse({ ok: false, error_code: 500 }, 500));

    await withClient(async (client) => {
      const result = await client.callTool({
        name: "bale_send_message",
        arguments: { chat_id: CHAT_ID, text: "سلام", confirm: true },
      });

      expect(result.isError).toBe(true);
      expect(textOf(result)).toMatch(/may or may not have been sent/i);
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("redacts the token from Bale descriptions and from URL-shaped text", () => {
    expect(redactSecrets(`Unauthorized for bot ${BOT_TOKEN}`, BOT_TOKEN)).toBe(
      "Unauthorized for bot [REDACTED]",
    );
    expect(redactSecrets(`path /bot${BOT_TOKEN}/getMe failed`, BOT_TOKEN)).toBe(
      "path /bot[REDACTED]/getMe failed",
    );

    const encoded = encodeURIComponent(BOT_TOKEN);
    expect(redactSecrets(`token=${encoded}`, BOT_TOKEN)).toBe("token=[REDACTED]");
  });

  it("redacts a token echoed in a Bale error description", async () => {
    stubFetch(
      jsonResponse(
        {
          ok: false,
          error_code: 401,
          description: `Unauthorized for bot ${BOT_TOKEN}`,
        },
        401,
      ),
    );

    await withClient(async (client) => {
      const result = await client.callTool({ name: "bale_get_me", arguments: {} });

      expect(result.isError).toBe(true);
      const text = textOf(result);
      expect(text).not.toContain(BOT_TOKEN);
      expect(text).toContain("[REDACTED]");
    });
  });
});
