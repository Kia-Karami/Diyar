import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clearCache, redactSecrets } from "../src/client.js";
import { createServer } from "../src/index.js";

const RUBIKA_TOKEN = "1234567890:AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA";
const EITAA_TOKEN = "TEST_EITAA_TOKEN_1234567890";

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

function stubJson(body: unknown, status = 200): FetchMock {
  return stubFetch(jsonResponse(body, status));
}

function stubSequence(...steps: Array<Response | Error>): FetchMock {
  const fetchMock = vi.fn();
  for (const step of steps) {
    if (step instanceof Error) {
      fetchMock.mockRejectedValueOnce(step);
    } else {
      fetchMock.mockResolvedValueOnce(step);
    }
  }
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

function stubRaw(body: string, status = 200): FetchMock {
  const fetchMock = vi.fn(
    async () => new Response(body, { status, headers: { "content-type": "text/html" } }),
  );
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
  const client = new Client({ name: "diyar-rubika-eitaa-test", version: "0.0.0" });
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
  vi.stubEnv("RUBIKA_BOT_TOKEN", RUBIKA_TOKEN);
  vi.stubEnv("EITAA_BOT_TOKEN", EITAA_TOKEN);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("mcp-rubika-eitaa", () => {
  it("lists the three messaging tools", async () => {
    await withClient(async (client) => {
      const listed = await client.listTools();
      expect(listed.tools.map((tool) => tool.name).sort()).toEqual([
        "messenger_get_me",
        "messenger_get_updates",
        "messenger_send_message",
      ]);
    });
  });

  it("sends a Rubika message with the token in the path and does not echo the text", async () => {
    const fetchMock = stubJson({ status: "OK", data: { message_id: "m-1001" } });

    await withClient(async (client) => {
      const result = await client.callTool({
        name: "messenger_send_message",
        arguments: {
          provider: "rubika",
          chat_id: "c0A1B2C3D4",
          text: "سلام از دیار",
          confirm: true,
        },
      });

      expect(result.isError).toBeFalsy();
      const data = jsonOf(result);
      expect(data.sent).toBe(true);
      expect(data.provider).toBe("rubika");
      expect(data.message_id).toBe("m-1001");
      expect(data.source).toBe("rubika-bot-api");
      expect(typeof data.retrieved_at).toBe("string");

      const output = textOf(result);
      expect(output).not.toContain("سلام از دیار");
      expect(output).not.toContain("c0A1B2C3D4");
    });

    const [url, init] = firstCall(fetchMock);
    expect(url).toBe(`https://botapi.rubika.ir/v3/${RUBIKA_TOKEN}/sendMessage`);
    expect(init?.method).toBe("POST");
    const headers = init?.headers as Record<string, string>;
    expect(headers["Content-Type"]).toBe("application/json");
    expect(headers["User-Agent"]).toContain("diyar-mcp/rubika-eitaa");
    const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
    expect(body.chat_id).toBe("c0A1B2C3D4");
    expect(body.text).toBe("سلام از دیار");
  });

  it("sends an Eitaa message with the Eitaa token and endpoint", async () => {
    const fetchMock = stubJson({ ok: true, result: { message_id: 85917 } });

    await withClient(async (client) => {
      const result = await client.callTool({
        name: "messenger_send_message",
        arguments: {
          provider: "eitaa",
          chat_id: "@mychannel",
          text: "سلام",
          confirm: true,
        },
      });

      expect(result.isError).toBeFalsy();
      const data = jsonOf(result);
      expect(data.sent).toBe(true);
      expect(data.provider).toBe("eitaa");
      expect(data.message_id).toBe(85917);
      expect(data.source).toBe("eitaa-bot-api");
      expect(textOf(result)).not.toContain("سلام");
    });

    const [url, init] = firstCall(fetchMock);
    expect(url).toBe(`https://eitaayar.ir/api/${EITAA_TOKEN}/sendMessage`);
    expect(init?.method).toBe("POST");
    const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
    expect(body.chat_id).toBe("@mychannel");
    expect(body.text).toBe("سلام");
  });

  it.each([
    { label: "missing confirm", args: { provider: "rubika", chat_id: "c1", text: "hello" } },
    {
      label: "confirm false",
      args: { provider: "rubika", chat_id: "c1", text: "hello", confirm: false },
    },
  ])("requires confirm: true ($label)", async ({ args }) => {
    const fetchMock = stubJson({ status: "OK", data: { message_id: "m-1" } });

    await withClient(async (client) => {
      const result = await client.callTool({
        name: "messenger_send_message",
        arguments: args,
      });

      expect(result.isError).toBe(true);
      expect(textOf(result)).toMatch(/confirm/i);
    });

    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("rejects empty message text before calling fetch", async () => {
    const fetchMock = stubJson({ status: "OK", data: { message_id: "m-1" } });

    await withClient(async (client) => {
      const result = await client.callTool({
        name: "messenger_send_message",
        arguments: { provider: "rubika", chat_id: "c1", text: "   ", confirm: true },
      });

      expect(result.isError).toBe(true);
      expect(textOf(result)).toMatch(/must not be empty/i);
    });

    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each([
    { provider: "rubika", envVar: "RUBIKA_BOT_TOKEN", setup: "rubika.ir/BotFather" },
    { provider: "eitaa", envVar: "EITAA_BOT_TOKEN", setup: "eitaayar.ir" },
  ])(
    "returns an actionable error when $envVar is missing, without calling fetch",
    async ({ provider, envVar, setup }) => {
      vi.stubEnv(envVar, "");
      const fetchMock = stubJson({ status: "OK", data: { message_id: "m-1" } });

      await withClient(async (client) => {
        const result = await client.callTool({
          name: "messenger_send_message",
          arguments: { provider, chat_id: "c1", text: "hello", confirm: true },
        });

        expect(result.isError).toBe(true);
        const text = textOf(result);
        expect(text).toContain(envVar);
        expect(text).toContain(setup);
      });

      expect(fetchMock).not.toHaveBeenCalled();
    },
  );

  it("reports Rubika INVALID_ACCESS as a bad token and redacts it", async () => {
    const fetchMock = stubJson({
      status: "INVALID_ACCESS",
      dev_message: "token is not valid.",
    });

    await withClient(async (client) => {
      const result = await client.callTool({
        name: "messenger_get_me",
        arguments: { provider: "rubika" },
      });

      expect(result.isError).toBe(true);
      const text = textOf(result);
      expect(text).toMatch(/RUBIKA_BOT_TOKEN/);
      expect(text).toMatch(/BotFather/);
      expect(text).not.toContain(RUBIKA_TOKEN);
      expect(text).not.toContain("/v3/");
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("reports Eitaa error_code 401 as a bad token and redacts it", async () => {
    const fetchMock = stubJson({
      ok: false,
      error_code: 401,
      description: "Unauthorized",
    });

    await withClient(async (client) => {
      const result = await client.callTool({
        name: "messenger_get_me",
        arguments: { provider: "eitaa" },
      });

      expect(result.isError).toBe(true);
      const text = textOf(result);
      expect(text).toMatch(/EITAA_BOT_TOKEN/);
      expect(text).not.toContain(EITAA_TOKEN);
      expect(text).not.toContain("/api/");
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it.each([
    { provider: "rubika", token: RUBIKA_TOKEN, envVar: "RUBIKA_BOT_TOKEN" },
    { provider: "eitaa", token: EITAA_TOKEN, envVar: "EITAA_BOT_TOKEN" },
  ] as const)(
    "reports a non-JSON HTTP 403 from $provider as an auth failure",
    async ({ provider, token, envVar }) => {
      const fetchMock = stubRaw("<html>forbidden</html>", 403);

      await withClient(async (client) => {
        const result = await client.callTool({
          name: "messenger_get_me",
          arguments: { provider },
        });

        expect(result.isError).toBe(true);
        const text = textOf(result);
        expect(text).toContain(envVar);
        expect(text).toMatch(/rejected the bot token/i);
        expect(text).not.toContain(token);
        expect(text).not.toContain("/v3/");
        expect(text).not.toContain("/api/");
      });

      expect(fetchMock).toHaveBeenCalledTimes(1);
    },
  );

  it("retries a read-only 429 and then succeeds", async () => {
    const fetchMock = stubSequence(
      jsonResponse({ status: "RATE_LIMIT" }, 429),
      jsonResponse({ status: "OK", data: { bot: { bot_id: "b-1" } } }),
    );

    await withClient(async (client) => {
      const result = await client.callTool({
        name: "messenger_get_me",
        arguments: { provider: "rubika" },
      });

      expect(result.isError).toBeFalsy();
      const data = jsonOf(result);
      const me = data.me as Record<string, unknown>;
      expect(me.bot_id).toBe("b-1");
    });

    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("retries a send after a 429, which was rejected and not delivered", async () => {
    const fetchMock = stubSequence(
      jsonResponse({ ok: false, error_code: 429, description: "Too Many Requests" }, 429),
      jsonResponse({ ok: true, result: { message_id: 42 } }),
    );

    await withClient(async (client) => {
      const result = await client.callTool({
        name: "messenger_send_message",
        arguments: { provider: "eitaa", chat_id: "c1", text: "hello", confirm: true },
      });

      expect(result.isError).toBeFalsy();
      expect(jsonOf(result).message_id).toBe(42);
    });

    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("does not retry a send after a 5xx and says it may have been sent", async () => {
    const fetchMock = stubJson({ error: "boom" }, 503);

    await withClient(async (client) => {
      const result = await client.callTool({
        name: "messenger_send_message",
        arguments: { provider: "rubika", chat_id: "c1", text: "hello", confirm: true },
      });

      expect(result.isError).toBe(true);
      expect(textOf(result)).toMatch(/may or may not have been sent/i);
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it.each(["rubika", "eitaa"] as const)("handles a non-JSON %s response", async (provider) => {
    const fetchMock = stubRaw("<html>bad gateway</html>", 200);

    await withClient(async (client) => {
      const result = await client.callTool({
        name: "messenger_get_me",
        arguments: { provider },
      });

      expect(result.isError).toBe(true);
      const text = textOf(result);
      expect(text).toMatch(/non-JSON/i);
      expect(text).not.toContain(RUBIKA_TOKEN);
      expect(text).not.toContain(EITAA_TOKEN);
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("redacts both tokens and token-bearing URL paths from text", () => {
    const redacted = redactSecrets(
      `failed https://botapi.rubika.ir/v3/${RUBIKA_TOKEN}/sendMessage and ` +
        `https://eitaayar.ir/api/${EITAA_TOKEN}/sendMessage`,
    );

    expect(redacted).toContain("[REDACTED]");
    expect(redacted).not.toContain(RUBIKA_TOKEN);
    expect(redacted).not.toContain(EITAA_TOKEN);
    expect(redacted).not.toContain(`/v3/${RUBIKA_TOKEN}`);
    expect(redacted).not.toContain(`/api/${EITAA_TOKEN}`);
  });

  it("redacts a token echoed in an API error detail", async () => {
    stubJson({
      ok: false,
      error_code: 500,
      description: `bad request https://eitaayar.ir/api/${EITAA_TOKEN}/sendMessage`,
    });

    await withClient(async (client) => {
      const result = await client.callTool({
        name: "messenger_send_message",
        arguments: { provider: "eitaa", chat_id: "c1", text: "hello", confirm: true },
      });

      expect(result.isError).toBe(true);
      const text = textOf(result);
      expect(text).not.toContain(EITAA_TOKEN);
      expect(text).not.toContain(`/api/${EITAA_TOKEN}`);
    });
  });

  it("redacts a token embedded in a network error and does not retry a send", async () => {
    const fetchMock = stubSequence(
      new Error(`connect ECONNREFUSED https://botapi.rubika.ir/v3/${RUBIKA_TOKEN}/sendMessage`),
    );

    await withClient(async (client) => {
      const result = await client.callTool({
        name: "messenger_send_message",
        arguments: { provider: "rubika", chat_id: "c1", text: "hello", confirm: true },
      });

      expect(result.isError).toBe(true);
      const text = textOf(result);
      expect(text).toMatch(/may or may not have been sent/i);
      expect(text).not.toContain(RUBIKA_TOKEN);
      expect(text).not.toContain("/v3/");
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("reads a Rubika bot profile and caches it for a short time", async () => {
    const fetchMock = stubJson({
      status: "OK",
      data: { bot: { bot_id: "b-1", bot_title: "Test Bot", username: "test_bot" } },
    });

    await withClient(async (client) => {
      const first = await client.callTool({
        name: "messenger_get_me",
        arguments: { provider: "rubika" },
      });
      const second = await client.callTool({
        name: "messenger_get_me",
        arguments: { provider: "rubika" },
      });

      expect(first.isError).toBeFalsy();
      expect(second.isError).toBeFalsy();
      const firstData = jsonOf(first);
      const secondData = jsonOf(second);
      expect((firstData.me as Record<string, unknown>).bot_id).toBe("b-1");
      expect(firstData.cached).toBe(false);
      expect(secondData.cached).toBe(true);
      expect(secondData.retrieved_at).toBe(firstData.retrieved_at);
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("reads an Eitaa bot profile", async () => {
    const fetchMock = stubJson({
      ok: true,
      result: {
        id: 112233,
        is_bot: true,
        first_name: "Eitaa",
        last_name: "eitaayar",
        username: "testAdmin",
      },
    });

    await withClient(async (client) => {
      const result = await client.callTool({
        name: "messenger_get_me",
        arguments: { provider: "eitaa" },
      });

      expect(result.isError).toBeFalsy();
      const data = jsonOf(result);
      const me = data.me as Record<string, unknown>;
      expect(me.id).toBe(112233);
      expect(me.username).toBe("testAdmin");
      expect(data.source).toBe("eitaa-bot-api");
    });

    const [url] = firstCall(fetchMock);
    expect(url).toBe(`https://eitaayar.ir/api/${EITAA_TOKEN}/getMe`);
  });

  it("reads Rubika updates with offset_id and limit", async () => {
    const fetchMock = stubJson({
      status: "OK",
      data: {
        updates: [{ type: "NewMessage", chat_id: "c1" }],
        next_offset_id: "offset-2",
      },
    });

    await withClient(async (client) => {
      const result = await client.callTool({
        name: "messenger_get_updates",
        arguments: { provider: "rubika", offset_id: "offset-1", limit: 5 },
      });

      expect(result.isError).toBeFalsy();
      const data = jsonOf(result);
      expect(data.updates).toEqual([{ type: "NewMessage", chat_id: "c1" }]);
      expect(data.next_offset_id).toBe("offset-2");
    });

    const [url, init] = firstCall(fetchMock);
    expect(url).toBe(`https://botapi.rubika.ir/v3/${RUBIKA_TOKEN}/getUpdates`);
    const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
    expect(body.offset_id).toBe("offset-1");
    expect(body.limit).toBe(5);
  });

  it("uses the default limit of 10 for Rubika updates", async () => {
    const fetchMock = stubJson({
      status: "OK",
      data: { updates: [], next_offset_id: "offset-0" },
    });

    await withClient(async (client) => {
      const result = await client.callTool({
        name: "messenger_get_updates",
        arguments: { provider: "rubika" },
      });

      expect(result.isError).toBeFalsy();
    });

    const [, init] = firstCall(fetchMock);
    const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
    expect(body.limit).toBe(10);
    expect(body.offset_id).toBeUndefined();
  });

  it("marks messenger_get_updates unavailable for Eitaa without calling fetch", async () => {
    const fetchMock = stubJson({ ok: true, result: {} });

    await withClient(async (client) => {
      const result = await client.callTool({
        name: "messenger_get_updates",
        arguments: { provider: "eitaa" },
      });

      expect(result.isError).toBe(true);
      expect(textOf(result)).toMatch(/no getUpdates|unavailable for provider eitaa/i);
    });

    expect(fetchMock).not.toHaveBeenCalled();
  });
});
