import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clearCache } from "../src/client.js";
import { createServer } from "../src/index.js";

const API_KEY = "TEST_SECRET_KEY_1234567890";

const SEND_RESPONSE = {
  return: { status: 200, message: "تایید شد" },
  entries: [
    {
      messageid: 101,
      message: "سلام",
      status: 5,
      statustext: "ارسال به مخابرات",
      sender: "10004346",
      receptor: "09121234567",
      date: 1735689600,
      cost: 120,
    },
    {
      messageid: 102,
      message: "سلام",
      status: 5,
      statustext: "ارسال به مخابرات",
      sender: "10004346",
      receptor: "09121112233",
      date: 1735689600,
      cost: 120,
    },
  ],
};

const OTP_RESPONSE = {
  return: { status: 200, message: "تایید شد" },
  entries: [
    {
      messageid: 8792343,
      message: "کد تایید عضویت: 852596",
      status: 5,
      statustext: "ارسال به مخابرات",
      sender: "10004346",
      receptor: "09121234567",
      date: 1735689600,
      cost: 120,
    },
  ],
};

const STATUS_RESPONSE = {
  return: { status: 200, message: "تایید شد" },
  entries: [
    {
      messageid: 85463238,
      status: 10,
      statustext: "رسیده به گیرنده",
      date: 1735689600,
      cost: 120,
    },
    {
      messageid: 85463239,
      status: 4,
      statustext: "ارسال به مخابرات",
    },
  ],
};

const ACCOUNT_RESPONSE = {
  return: { status: 200, message: "تایید شد" },
  entries: {
    remaincredit: 1500000,
    expiredate: 1735689600,
    type: "master",
  },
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
  const client = new Client({ name: "diyar-kavenegar-test", version: "0.0.0" });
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
  vi.stubEnv("KAVENEGAR_API_KEY", API_KEY);
  vi.stubEnv("KAVENEGAR_SENDER", "10004346");
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("mcp-kavenegar", () => {
  it("lists the four Kavenegar tools", async () => {
    await withClient(async (client) => {
      const listed = await client.listTools();
      expect(listed.tools.map((tool) => tool.name).sort()).toEqual([
        "kavenegar_account_info",
        "kavenegar_message_status",
        "kavenegar_send_otp",
        "kavenegar_send_sms",
      ]);
    });
  });

  it("sends an SMS to multiple receptors and returns ids, status, and cost", async () => {
    const fetchMock = stubFetch(jsonResponse(SEND_RESPONSE));

    await withClient(async (client) => {
      const result = await client.callTool({
        name: "kavenegar_send_sms",
        arguments: {
          receptor: "09121234567,09121112233",
          message: "سلام",
          confirm: true,
        },
      });

      expect(result.isError).toBeFalsy();
      const data = jsonOf(result);
      expect(data.sent).toBe(true);
      expect(data.message_ids).toEqual([101, 102]);
      expect(data.cost_total_rials).toBe(240);
      expect(data.source).toBe("kavenegar-api");
      expect(typeof data.retrieved_at).toBe("string");

      const messages = data.messages as Array<Record<string, unknown>>;
      expect(messages[0]?.message_id).toBe(101);
      expect(messages[0]?.status).toBe(5);
      expect(messages[0]?.status_meaning).toBe("sent to carrier");
      expect(messages[0]?.cost).toBe(120);
    });

    const [url, init] = firstCall(fetchMock);
    const parsedUrl = new URL(url);
    expect(parsedUrl.pathname).toBe(`/v1/${API_KEY}/sms/send.json`);
    expect(init?.method).toBe("POST");

    const body = new URLSearchParams(String(init?.body));
    expect(body.get("receptor")).toBe("09121234567,09121112233");
    expect(body.get("message")).toBe("سلام");
    expect(body.get("sender")).toBe("10004346");

    const headers = init?.headers as Record<string, string>;
    expect(headers["User-Agent"]).toContain("diyar-mcp/kavenegar");
    expect(headers["Content-Type"]).toBe("application/x-www-form-urlencoded");
  });

  it("returns an actionable error when KAVENEGAR_API_KEY is missing, without calling fetch", async () => {
    vi.stubEnv("KAVENEGAR_API_KEY", "");
    const fetchMock = stubFetch(jsonResponse(SEND_RESPONSE));

    await withClient(async (client) => {
      const result = await client.callTool({
        name: "kavenegar_send_sms",
        arguments: {
          receptor: "09121234567",
          message: "سلام",
          confirm: true,
        },
      });

      expect(result.isError).toBe(true);
      const text = textOf(result);
      expect(text).toContain("KAVENEGAR_API_KEY");
      expect(text).toContain("console.kavenegar.com");
    });

    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("rejects an invalid Iranian mobile number before calling fetch", async () => {
    const fetchMock = stubFetch(jsonResponse(SEND_RESPONSE));

    await withClient(async (client) => {
      const result = await client.callTool({
        name: "kavenegar_send_sms",
        arguments: {
          receptor: "12345",
          message: "سلام",
          confirm: true,
        },
      });

      expect(result.isError).toBe(true);
      expect(textOf(result)).toMatch(/Iranian mobile/i);
    });

    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("requires confirm: true before sending", async () => {
    const fetchMock = stubFetch(jsonResponse(SEND_RESPONSE));

    await withClient(async (client) => {
      const result = await client.callTool({
        name: "kavenegar_send_sms",
        arguments: {
          receptor: "09121234567",
          message: "سلام",
        },
      });

      expect(result.isError).toBe(true);
      expect(textOf(result)).toMatch(/confirm/i);
    });

    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each([401, 403])(
    "reports HTTP %s as an invalid API key and redacts the key",
    async (status) => {
      const fetchMock = stubFetch(
        jsonResponse(
          {
            return: { status, message: "کد شناسائی معتبر نمی باشد" },
            entries: null,
          },
          status,
        ),
      );

      await withClient(async (client) => {
        const result = await client.callTool({
          name: "kavenegar_account_info",
          arguments: {},
        });

        expect(result.isError).toBe(true);
        const text = textOf(result);
        expect(text).toMatch(/API key is invalid/i);
        expect(text).not.toContain(API_KEY);
        expect(text).not.toContain("/v1/");
        expect(text).not.toMatch(/https?:\/\//i);
      });

      expect(fetchMock).toHaveBeenCalledTimes(1);
    },
  );

  it("reports a non-JSON 403 as an invalid API key instead of a parse error", async () => {
    const fetchMock = vi.fn(
      async () =>
        new Response("<html>forbidden</html>", {
          status: 403,
          headers: { "content-type": "text/html" },
        }),
    );
    vi.stubGlobal("fetch", fetchMock);

    await withClient(async (client) => {
      const result = await client.callTool({
        name: "kavenegar_account_info",
        arguments: {},
      });

      expect(result.isError).toBe(true);
      const text = textOf(result);
      expect(text).toMatch(/API key is invalid/i);
      expect(text).not.toContain(API_KEY);
      expect(text).not.toContain("/v1/");
      expect(text).not.toMatch(/https?:\/\//i);
    });
  });

  it("reports a Kavenegar API error with an actionable hint", async () => {
    stubFetch(
      jsonResponse({
        return: { status: 418, message: "اعتبار شما کافی نمی باشد" },
        entries: null,
      }),
    );

    await withClient(async (client) => {
      const result = await client.callTool({
        name: "kavenegar_send_sms",
        arguments: {
          receptor: "09121234567",
          message: "سلام",
          confirm: true,
        },
      });

      expect(result.isError).toBe(true);
      const text = textOf(result);
      expect(text).toContain("418");
      expect(text).toMatch(/credit/i);
      expect(text).not.toContain(API_KEY);
    });
  });

  it("looks up message status", async () => {
    const fetchMock = stubFetch(jsonResponse(STATUS_RESPONSE));

    await withClient(async (client) => {
      const result = await client.callTool({
        name: "kavenegar_message_status",
        arguments: { message_ids: "85463238,85463239" },
      });

      expect(result.isError).toBeFalsy();
      const data = jsonOf(result);
      expect(data.message_ids).toEqual([85463238, 85463239]);

      const messages = data.messages as Array<Record<string, unknown>>;
      expect(messages[0]?.status).toBe(10);
      expect(messages[0]?.status_meaning).toBe("delivered");
      expect(messages[0]?.status_text).toBe("رسیده به گیرنده");
      expect(messages[0]?.date_iso).toBe("2025-01-01T00:00:00.000Z");
      expect(messages[0]?.cost).toBe(120);
      expect(messages[1]?.status_meaning).toBe("sent to carrier");
    });

    const [url, init] = firstCall(fetchMock);
    const parsedUrl = new URL(url);
    expect(parsedUrl.pathname).toBe(`/v1/${API_KEY}/sms/status.json`);
    expect(parsedUrl.searchParams.get("messageid")).toBe("85463238,85463239");
    expect(init?.method).toBe("GET");
  });

  it("sends an OTP through verify/lookup and never uses the plain SMS endpoint", async () => {
    const fetchMock = stubFetch(jsonResponse(OTP_RESPONSE));

    await withClient(async (client) => {
      const result = await client.callTool({
        name: "kavenegar_send_otp",
        arguments: {
          receptor: "+989121234567",
          token: "852596",
          template: "myverification",
          confirm: true,
        },
      });

      expect(result.isError).toBeFalsy();
      const data = jsonOf(result);
      expect(data.sent).toBe(true);
      expect(data.message_ids).toEqual([8792343]);
      expect(data.cost_total_rials).toBe(120);
    });

    const [url, init] = firstCall(fetchMock);
    const parsedUrl = new URL(url);
    expect(parsedUrl.pathname).toBe(`/v1/${API_KEY}/verify/lookup.json`);
    expect(init?.method).toBe("POST");

    const body = new URLSearchParams(String(init?.body));
    expect(body.get("receptor")).toBe("09121234567");
    expect(body.get("token")).toBe("852596");
    expect(body.get("template")).toBe("myverification");
    expect(body.get("type")).toBe("sms");
  });

  it("returns account credit and details", async () => {
    const fetchMock = stubFetch(jsonResponse(ACCOUNT_RESPONSE));

    await withClient(async (client) => {
      const result = await client.callTool({
        name: "kavenegar_account_info",
        arguments: {},
      });

      expect(result.isError).toBeFalsy();
      const data = jsonOf(result);
      expect(data.source).toBe("kavenegar-api");
      expect(typeof data.retrieved_at).toBe("string");

      const account = data.account as Record<string, unknown>;
      expect(account.remaining_credit_rials).toBe(1500000);
      expect(account.remaining_credit_tomans).toBe(150000);
      expect(account.account_type).toBe("master");
      expect(account.expires_at).toBe("2025-01-01T00:00:00.000Z");
    });

    const [url] = firstCall(fetchMock);
    expect(new URL(url).pathname).toBe(`/v1/${API_KEY}/account/info.json`);
  });

  it("caches read-only GET responses for a short time", async () => {
    const fetchMock = stubFetch(jsonResponse(ACCOUNT_RESPONSE));

    await withClient(async (client) => {
      const first = await client.callTool({
        name: "kavenegar_account_info",
        arguments: {},
      });
      const second = await client.callTool({
        name: "kavenegar_account_info",
        arguments: {},
      });

      expect(first.isError).toBeFalsy();
      expect(second.isError).toBeFalsy();
      const firstData = jsonOf(first);
      const secondData = jsonOf(second);
      expect(secondData.account).toEqual(firstData.account);
      expect(firstData.cached).toBe(false);
      expect(secondData.cached).toBe(true);
      expect(secondData.retrieved_at).toBe(firstData.retrieved_at);
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("handles a non-JSON response without leaking the key", async () => {
    const fetchMock = vi.fn(
      async () =>
        new Response("<html>bad gateway</html>", {
          status: 200,
          headers: { "content-type": "text/html" },
        }),
    );
    vi.stubGlobal("fetch", fetchMock);

    await withClient(async (client) => {
      const result = await client.callTool({
        name: "kavenegar_account_info",
        arguments: {},
      });

      expect(result.isError).toBe(true);
      const text = textOf(result);
      expect(text).toMatch(/non-JSON/i);
      expect(text).not.toContain(API_KEY);
      expect(text).not.toContain("/v1/");
    });
  });

  it("redacts the API key when a network error embeds the request URL", async () => {
    const fetchMock = stubFetchError(
      new Error(`connect ECONNREFUSED https://api.kavenegar.com/v1/${API_KEY}/sms/send.json`),
    );

    await withClient(async (client) => {
      const result = await client.callTool({
        name: "kavenegar_send_sms",
        arguments: {
          receptor: "09121234567",
          message: "سلام",
          confirm: true,
        },
      });

      expect(result.isError).toBe(true);
      const text = textOf(result);
      expect(text).toMatch(/may or may not have been sent/i);
      expect(text).not.toContain(API_KEY);
      expect(text).not.toContain("/v1/");
    });

    // A POST must not be retried automatically: that could send twice.
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
