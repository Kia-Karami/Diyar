import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clearCache, redactSecrets } from "../src/client.js";
import { createServer } from "../src/index.js";

const TOKEN = "123456789:AAF-test-token-for-diyar-1234567890";

const ME_RESPONSE = {
  ok: true,
  result: {
    id: 123456789,
    is_bot: true,
    first_name: "Diyar Test",
    username: "diyar_test_bot",
    can_join_groups: true,
    can_read_all_group_messages: false,
  },
};

const CHAT_RESPONSE = {
  ok: true,
  result: {
    id: -1001234567890,
    type: "supergroup",
    title: "Diyar Test Group",
    username: "diyar_test_group",
    description: "A group for tests",
    member_count: 42,
    is_forum: false,
  },
};

const UPDATES_RESPONSE = {
  ok: true,
  result: [
    {
      update_id: 10,
      message: {
        message_id: 5,
        date: 1735689600,
        chat: { id: 123456789, type: "private", first_name: "Ali" },
        from: { id: 123456789, is_bot: false, first_name: "Ali" },
        text: "سلام",
      },
    },
  ],
};

const SENT_RESPONSE = {
  ok: true,
  result: {
    message_id: 55,
    date: 1735689600,
    chat: { id: 123456789, type: "private", first_name: "Ali", username: "ali" },
    text: "سلام دیار",
  },
};

type FetchMock = ReturnType<typeof vi.fn>;

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function errorResponse(
  status: number,
  description: string,
  extra: Record<string, unknown> = {},
): Response {
  return jsonResponse({ ok: false, error_code: status, description, ...extra }, status);
}

function stubFetch(...responses: Response[]): FetchMock {
  const fetchMock = vi.fn();
  for (const response of responses) {
    fetchMock.mockResolvedValueOnce(response);
  }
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
  const client = new Client({ name: "diyar-telegram-test", version: "0.0.0" });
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
  vi.stubEnv("TELEGRAM_BOT_TOKEN", TOKEN);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("mcp-telegram", () => {
  it("lists the four Telegram tools", async () => {
    await withClient(async (client) => {
      const listed = await client.listTools();
      expect(listed.tools.map((tool) => tool.name).sort()).toEqual([
        "telegram_get_chat",
        "telegram_get_me",
        "telegram_get_updates",
        "telegram_send_message",
      ]);
    });
  });

  it("reads the bot profile with getMe", async () => {
    const fetchMock = stubFetch(jsonResponse(ME_RESPONSE));

    await withClient(async (client) => {
      const result = await client.callTool({ name: "telegram_get_me", arguments: {} });

      expect(result.isError).toBeFalsy();
      const data = jsonOf(result);
      expect(data.source).toBe("telegram-bot-api");
      expect(typeof data.retrieved_at).toBe("string");
      expect(data.cached).toBe(false);

      const user = data.user as Record<string, unknown>;
      expect(user.id).toBe(123456789);
      expect(user.is_bot).toBe(true);
      expect(user.first_name).toBe("Diyar Test");
      expect(user.username).toBe("diyar_test_bot");
    });

    const [url, init] = firstCall(fetchMock);
    expect(new URL(url).pathname).toBe(`/bot${TOKEN}/getMe`);
    expect(init?.method).toBe("GET");
    const headers = init?.headers as Record<string, string>;
    expect(headers["User-Agent"]).toContain("diyar-mcp/telegram");
    expect(headers["User-Agent"]).toContain("github.com/Kia-Karami/Diyar");
  });

  it("reads a chat with getChat and normalises the known fields", async () => {
    const fetchMock = stubFetch(jsonResponse(CHAT_RESPONSE));

    await withClient(async (client) => {
      const result = await client.callTool({
        name: "telegram_get_chat",
        arguments: { chat_id: "@diyar_test_group" },
      });

      expect(result.isError).toBeFalsy();
      const data = jsonOf(result);
      const chat = data.chat as Record<string, unknown>;
      expect(chat.id).toBe(-1001234567890);
      expect(chat.type).toBe("supergroup");
      expect(chat.title).toBe("Diyar Test Group");
      expect(chat.member_count).toBe(42);
      expect(chat.is_forum).toBe(false);
    });

    const [url, init] = firstCall(fetchMock);
    const parsedUrl = new URL(url);
    expect(parsedUrl.pathname).toBe(`/bot${TOKEN}/getChat`);
    expect(parsedUrl.searchParams.get("chat_id")).toBe("@diyar_test_group");
    expect(init?.method).toBe("GET");
  });

  it("reads pending updates with offset, limit, and timeout", async () => {
    const fetchMock = stubFetch(jsonResponse(UPDATES_RESPONSE));

    await withClient(async (client) => {
      const result = await client.callTool({
        name: "telegram_get_updates",
        arguments: { offset: 10, limit: 5, timeout: 0 },
      });

      expect(result.isError).toBeFalsy();
      const data = jsonOf(result);
      expect(data.count).toBe(1);
      const updates = data.updates as Array<Record<string, unknown>>;
      expect(updates[0]?.update_id).toBe(10);
      const message = updates[0]?.message as Record<string, unknown>;
      expect(message.text).toBe("سلام");
    });

    const [url, init] = firstCall(fetchMock);
    const parsedUrl = new URL(url);
    expect(parsedUrl.pathname).toBe(`/bot${TOKEN}/getUpdates`);
    expect(parsedUrl.searchParams.get("offset")).toBe("10");
    expect(parsedUrl.searchParams.get("limit")).toBe("5");
    expect(parsedUrl.searchParams.get("timeout")).toBe("0");
    expect(init?.method).toBe("GET");
  });

  it("sends a message with formatting and no link preview, without echoing the text", async () => {
    const fetchMock = stubFetch(jsonResponse(SENT_RESPONSE));

    await withClient(async (client) => {
      const result = await client.callTool({
        name: "telegram_send_message",
        arguments: {
          chat_id: 123456789,
          text: "سلام دیار",
          parse_mode: "HTML",
          disable_preview: true,
          confirm: true,
        },
      });

      expect(result.isError).toBeFalsy();
      const data = jsonOf(result);
      expect(data.sent).toBe(true);
      expect(data.message_id).toBe(55);
      expect(data.date_iso).toBe("2025-01-01T00:00:00.000Z");
      expect(data.source).toBe("telegram-bot-api");
      const chat = data.chat as Record<string, unknown>;
      expect(chat.id).toBe(123456789);
      // The message text is not echoed next to the chat id.
      expect(textOf(result)).not.toContain("سلام دیار");
    });

    const [url, init] = firstCall(fetchMock);
    expect(new URL(url).pathname).toBe(`/bot${TOKEN}/sendMessage`);
    expect(init?.method).toBe("POST");
    const headers = init?.headers as Record<string, string>;
    expect(headers["Content-Type"]).toBe("application/json");

    const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
    expect(body.chat_id).toBe(123456789);
    expect(body.text).toBe("سلام دیار");
    expect(body.parse_mode).toBe("HTML");
    expect(body.link_preview_options).toEqual({ is_disabled: true });
  });

  it("accepts a @username chat id and only sends the preview option when enabled", async () => {
    const fetchMock = stubFetch(jsonResponse(SENT_RESPONSE));

    await withClient(async (client) => {
      const result = await client.callTool({
        name: "telegram_send_message",
        arguments: { chat_id: "@diyar_test_channel", text: "hello", confirm: true },
      });

      expect(result.isError).toBeFalsy();
    });

    const [, init] = firstCall(fetchMock);
    const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
    expect(body.chat_id).toBe("@diyar_test_channel");
    expect(body).not.toHaveProperty("parse_mode");
    expect(body).not.toHaveProperty("link_preview_options");
  });

  it("returns an actionable error when TELEGRAM_BOT_TOKEN is missing, without calling fetch", async () => {
    vi.stubEnv("TELEGRAM_BOT_TOKEN", "");
    const fetchMock = stubFetch(jsonResponse(ME_RESPONSE));

    await withClient(async (client) => {
      const result = await client.callTool({ name: "telegram_get_me", arguments: {} });

      expect(result.isError).toBe(true);
      const text = textOf(result);
      expect(text).toContain("TELEGRAM_BOT_TOKEN");
      expect(text).toContain("t.me/BotFather");
      expect(text).toMatch(/not set/i);
    });

    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("requires confirm: true before sending", async () => {
    const fetchMock = stubFetch(jsonResponse(SENT_RESPONSE));

    await withClient(async (client) => {
      const result = await client.callTool({
        name: "telegram_send_message",
        arguments: { chat_id: 123456789, text: "hello" },
      });

      expect(result.isError).toBe(true);
      expect(textOf(result)).toMatch(/confirm/i);
    });

    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("rejects text longer than 4096 characters before calling fetch", async () => {
    const fetchMock = stubFetch(jsonResponse(SENT_RESPONSE));

    await withClient(async (client) => {
      const result = await client.callTool({
        name: "telegram_send_message",
        arguments: { chat_id: 123456789, text: "a".repeat(4097), confirm: true },
      });

      expect(result.isError).toBe(true);
      expect(textOf(result)).toMatch(/4096|too big|at most/i);
    });

    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("reports HTTP 401 as an invalid bot token and redacts the token", async () => {
    const fetchMock = stubFetch(errorResponse(401, "Unauthorized"));

    await withClient(async (client) => {
      const result = await client.callTool({ name: "telegram_get_me", arguments: {} });

      expect(result.isError).toBe(true);
      const text = textOf(result);
      expect(text).toMatch(/invalid/i);
      expect(text).toContain("TELEGRAM_BOT_TOKEN");
      expect(text).toContain("t.me/BotFather");
      expect(text).not.toContain(TOKEN);
      expect(text).not.toContain("/bot");
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("reports HTTP 403 with the chat permission hint", async () => {
    stubFetch(errorResponse(403, `Forbidden: bot is not a member of the channel chat (${TOKEN})`));

    await withClient(async (client) => {
      const result = await client.callTool({
        name: "telegram_get_chat",
        arguments: { chat_id: "@diyar_test_channel" },
      });

      expect(result.isError).toBe(true);
      const text = textOf(result);
      expect(text).toContain("403");
      expect(text).toMatch(/blocked|permission|member/i);
      expect(text).not.toContain(TOKEN);
      expect(text).not.toContain("/bot");
    });
  });

  it("reports HTTP 404 as an invalid or incomplete token", async () => {
    stubFetch(errorResponse(404, "Not Found"));

    await withClient(async (client) => {
      const result = await client.callTool({ name: "telegram_get_me", arguments: {} });

      expect(result.isError).toBe(true);
      const text = textOf(result);
      expect(text).toContain("404");
      expect(text).toContain("TELEGRAM_BOT_TOKEN");
      expect(text).not.toContain(TOKEN);
    });
  });

  it("retries a 429 for a send when the requested wait is short", async () => {
    const fetchMock = stubFetch(
      errorResponse(429, "Too Many Requests: retry after 0", { parameters: { retry_after: 0 } }),
      jsonResponse(SENT_RESPONSE),
    );

    await withClient(async (client) => {
      const result = await client.callTool({
        name: "telegram_send_message",
        arguments: { chat_id: 123456789, text: "hello", confirm: true },
      });

      expect(result.isError).toBeFalsy();
      expect(jsonOf(result).sent).toBe(true);
    });

    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("does not sit on a long 429 wait and returns the retry delay", async () => {
    const fetchMock = stubFetch(
      errorResponse(429, "Too Many Requests: retry after 30", { parameters: { retry_after: 30 } }),
    );

    await withClient(async (client) => {
      const result = await client.callTool({
        name: "telegram_send_message",
        arguments: { chat_id: 123456789, text: "hello", confirm: true },
      });

      expect(result.isError).toBe(true);
      const text = textOf(result);
      expect(text).toContain("429");
      expect(text).toContain("30");
      expect(text).not.toContain(TOKEN);
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("reports malformed JSON without leaking the token", async () => {
    const fetchMock = vi.fn(
      async () =>
        new Response("<html>bad gateway</html>", {
          status: 200,
          headers: { "content-type": "text/html" },
        }),
    );
    vi.stubGlobal("fetch", fetchMock);

    await withClient(async (client) => {
      const result = await client.callTool({ name: "telegram_get_me", arguments: {} });

      expect(result.isError).toBe(true);
      const text = textOf(result);
      expect(text).toMatch(/non-JSON/i);
      expect(text).not.toContain(TOKEN);
      expect(text).not.toContain("/bot");
    });
  });

  it("never retries a send after a network error and says the message may have been sent", async () => {
    const fetchMock = vi.fn(async () => {
      throw new Error(`connect ECONNREFUSED https://api.telegram.org/bot${TOKEN}/sendMessage`);
    });
    vi.stubGlobal("fetch", fetchMock);

    await withClient(async (client) => {
      const result = await client.callTool({
        name: "telegram_send_message",
        arguments: { chat_id: 123456789, text: "hello", confirm: true },
      });

      expect(result.isError).toBe(true);
      const text = textOf(result);
      expect(text).toMatch(/may or may not have been sent/i);
      expect(text).not.toContain(TOKEN);
      expect(text).not.toContain("/bot");
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("never retries a send after a 5xx", async () => {
    const fetchMock = stubFetch(errorResponse(500, "Internal Server Error"));

    await withClient(async (client) => {
      const result = await client.callTool({
        name: "telegram_send_message",
        arguments: { chat_id: 123456789, text: "hello", confirm: true },
      });

      expect(result.isError).toBe(true);
      const text = textOf(result);
      expect(text).toMatch(/unavailable|500/i);
      expect(text).toMatch(/may or may not have been sent/i);
      expect(text).not.toContain(TOKEN);
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("retries a read after a 5xx and then succeeds", async () => {
    const fetchMock = stubFetch(
      errorResponse(500, "Internal Server Error"),
      jsonResponse(ME_RESPONSE),
    );

    await withClient(async (client) => {
      const result = await client.callTool({ name: "telegram_get_me", arguments: {} });

      expect(result.isError).toBeFalsy();
      expect(jsonOf(result).cached).toBe(false);
    });

    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("caches read-only getMe responses for a short time", async () => {
    const fetchMock = stubFetch(jsonResponse(ME_RESPONSE));

    await withClient(async (client) => {
      const first = await client.callTool({ name: "telegram_get_me", arguments: {} });
      const second = await client.callTool({ name: "telegram_get_me", arguments: {} });

      expect(first.isError).toBeFalsy();
      expect(second.isError).toBeFalsy();
      const firstData = jsonOf(first);
      const secondData = jsonOf(second);
      expect(secondData.cached).toBe(true);
      expect(secondData.user).toEqual(firstData.user);
      expect(secondData.retrieved_at).toBe(firstData.retrieved_at);
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("reports HTTP 409 for getUpdates as a webhook conflict", async () => {
    stubFetch(errorResponse(409, "Conflict: can't use getUpdates method while webhook is active"));

    await withClient(async (client) => {
      const result = await client.callTool({
        name: "telegram_get_updates",
        arguments: { limit: 1, timeout: 0 },
      });

      expect(result.isError).toBe(true);
      const text = textOf(result);
      expect(text).toContain("409");
      expect(text).toMatch(/webhook/i);
      expect(text).not.toContain(TOKEN);
    });
  });

  it("redacts the token from text and any /bot<token>/ path fragment", () => {
    const text = redactSecrets(
      `connect ECONNREFUSED https://api.telegram.org/bot${TOKEN}/sendMessage`,
    );
    expect(text).not.toContain(TOKEN);
    expect(text).not.toContain(`/bot${TOKEN}`);
    expect(text).toContain("/bot[REDACTED]");
  });
});
