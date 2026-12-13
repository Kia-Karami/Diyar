import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clearCache } from "../src/client.js";
import { createServer } from "../src/index.js";

const API_KEY = "TEST_CONSOLE_KEY_1234567890";

const SIMPLE_RESPONSE = {
  recId: 3741437414,
  status: "OK",
};

const ADVANCED_RESPONSE = {
  recIds: [3741437414, 3741537415],
  status: "OK",
};

const OTP_RESPONSE = {
  code: "852596",
  status: "OK",
};

const STATUS_RESPONSE = {
  results: ["رسیده به گوشی", "ارسال شده"],
  resultsAsCode: [1, 200],
  status: "OK",
};

const CREDIT_RESPONSE = {
  amount: 37414,
  status: "OK",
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

function bodyOf(init: RequestInit | undefined): Record<string, unknown> {
  return JSON.parse(String(init?.body)) as Record<string, unknown>;
}

async function withClient(run: (client: Client) => Promise<void>): Promise<void> {
  const server = createServer();
  const client = new Client({ name: "diyar-melipayamak-test", version: "0.0.0" });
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
  vi.stubEnv("MELIPAYAMAK_API_KEY", API_KEY);
  vi.stubEnv("MELIPAYAMAK_SENDER", "50001234");
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("mcp-melipayamak", () => {
  it("lists the four Melipayamak tools", async () => {
    await withClient(async (client) => {
      const listed = await client.listTools();
      expect(listed.tools.map((tool) => tool.name).sort()).toEqual([
        "melipayamak_account_credit",
        "melipayamak_message_status",
        "melipayamak_send_otp",
        "melipayamak_send_sms",
      ]);
    });
  });

  it("sends an SMS to one receptor through the simple endpoint", async () => {
    const fetchMock = stubFetch(jsonResponse(SIMPLE_RESPONSE));

    await withClient(async (client) => {
      const result = await client.callTool({
        name: "melipayamak_send_sms",
        arguments: {
          receptor: "09121234567",
          message: "سلام",
          confirm: true,
        },
      });

      expect(result.isError).toBeFalsy();
      const data = jsonOf(result);
      expect(data.sent).toBe(true);
      expect(data.rec_ids).toEqual([3741437414]);
      expect(data.recipients_count).toBe(1);
      expect(data.source).toBe("melipayamak-api");
      expect(typeof data.retrieved_at).toBe("string");

      // The message text and the recipient number are not echoed.
      expect(textOf(result)).not.toContain("سلام");
      expect(textOf(result)).not.toContain("09121234567");
    });

    const [url, init] = firstCall(fetchMock);
    const parsedUrl = new URL(url);
    expect(parsedUrl.origin).toBe("https://console.melipayamak.com");
    expect(parsedUrl.pathname).toBe(`/api/send/simple/${API_KEY}`);
    expect(init?.method).toBe("POST");

    const body = bodyOf(init);
    expect(body).toEqual({ from: "50001234", to: "09121234567", text: "سلام" });

    const headers = init?.headers as Record<string, string>;
    expect(headers["User-Agent"]).toContain("diyar-mcp/melipayamak");
    expect(headers["Content-Type"]).toBe("application/json");
  });

  it("sends to several receptors through the advanced endpoint", async () => {
    const fetchMock = stubFetch(jsonResponse(ADVANCED_RESPONSE));

    await withClient(async (client) => {
      const result = await client.callTool({
        name: "melipayamak_send_sms",
        arguments: {
          receptor: ["+989121234567", "09121112233"],
          message: "سلام",
          sender: "50009999",
          confirm: true,
        },
      });

      expect(result.isError).toBeFalsy();
      const data = jsonOf(result);
      expect(data.rec_ids).toEqual([3741437414, 3741537415]);
      expect(data.recipients_count).toBe(2);
    });

    const [url, init] = firstCall(fetchMock);
    expect(new URL(url).pathname).toBe(`/api/send/advanced/${API_KEY}`);
    expect(init?.method).toBe("POST");
    expect(bodyOf(init)).toEqual({
      from: "50009999",
      to: ["09121234567", "09121112233"],
      text: "سلام",
      udh: "",
    });
  });

  it("requires a sender line", async () => {
    vi.stubEnv("MELIPAYAMAK_SENDER", "");
    const fetchMock = stubFetch(jsonResponse(SIMPLE_RESPONSE));

    await withClient(async (client) => {
      const result = await client.callTool({
        name: "melipayamak_send_sms",
        arguments: {
          receptor: "09121234567",
          message: "سلام",
          confirm: true,
        },
      });

      expect(result.isError).toBe(true);
      expect(textOf(result)).toContain("MELIPAYAMAK_SENDER");
    });

    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("returns an actionable error when MELIPAYAMAK_API_KEY is missing, without calling fetch", async () => {
    vi.stubEnv("MELIPAYAMAK_API_KEY", "");
    const fetchMock = stubFetch(jsonResponse(SIMPLE_RESPONSE));

    await withClient(async (client) => {
      const result = await client.callTool({
        name: "melipayamak_send_sms",
        arguments: {
          receptor: "09121234567",
          message: "سلام",
          confirm: true,
        },
      });

      expect(result.isError).toBe(true);
      const text = textOf(result);
      expect(text).toContain("MELIPAYAMAK_API_KEY");
      expect(text).toContain("console.melipayamak.com");
    });

    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("rejects an invalid Iranian mobile number before calling fetch and masks it", async () => {
    const fetchMock = stubFetch(jsonResponse(SIMPLE_RESPONSE));

    await withClient(async (client) => {
      const result = await client.callTool({
        name: "melipayamak_send_sms",
        arguments: {
          receptor: "55555",
          message: "سلام",
          confirm: true,
        },
      });

      expect(result.isError).toBe(true);
      const text = textOf(result);
      expect(text).toMatch(/Iranian mobile/i);
      expect(text).not.toContain("55555");
      expect(text).toContain("****");
    });

    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("requires confirm: true before sending", async () => {
    const fetchMock = stubFetch(jsonResponse(SIMPLE_RESPONSE));

    await withClient(async (client) => {
      const result = await client.callTool({
        name: "melipayamak_send_sms",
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

  it("sends an OTP to exactly one receptor and returns the generated code", async () => {
    const fetchMock = stubFetch(jsonResponse(OTP_RESPONSE));

    await withClient(async (client) => {
      const result = await client.callTool({
        name: "melipayamak_send_otp",
        arguments: {
          receptor: "+989121234567",
          confirm: true,
        },
      });

      expect(result.isError).toBeFalsy();
      const data = jsonOf(result);
      expect(data.sent).toBe(true);
      expect(data.code).toBe("852596");
      expect(data.source).toBe("melipayamak-api");
    });

    const [url, init] = firstCall(fetchMock);
    expect(new URL(url).pathname).toBe(`/api/send/otp/${API_KEY}`);
    expect(init?.method).toBe("POST");
    expect(bodyOf(init)).toEqual({ to: "09121234567" });
  });

  it("passes the OTP settings record id as `with`", async () => {
    const fetchMock = stubFetch(jsonResponse(OTP_RESPONSE));

    await withClient(async (client) => {
      const result = await client.callTool({
        name: "melipayamak_send_otp",
        arguments: {
          receptor: "09121234567",
          otp_record_id: 5824,
          confirm: true,
        },
      });

      expect(result.isError).toBeFalsy();
    });

    const [, init] = firstCall(fetchMock);
    expect(bodyOf(init)).toEqual({ to: "09121234567", with: 5824 });
  });

  it("rejects more than one recipient for the OTP tool", async () => {
    const fetchMock = stubFetch(jsonResponse(OTP_RESPONSE));

    await withClient(async (client) => {
      const result = await client.callTool({
        name: "melipayamak_send_otp",
        arguments: {
          receptor: ["09121234567", "09121112233"],
          confirm: true,
        },
      });

      expect(result.isError).toBe(true);
    });

    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("reports HTTP 400 invalid-key JSON as an invalid API key and redacts it", async () => {
    const fetchMock = stubFetch(jsonResponse({ status: "کلید کنسول معتبر نیست" }, 400));

    await withClient(async (client) => {
      const result = await client.callTool({
        name: "melipayamak_account_credit",
        arguments: {},
      });

      expect(result.isError).toBe(true);
      const text = textOf(result);
      expect(text).toMatch(/API key/i);
      expect(text).toContain("MELIPAYAMAK_API_KEY");
      expect(text).not.toContain(API_KEY);
      expect(text).not.toMatch(/https?:\/\/console\.melipayamak\.com\/api/i);
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("reports an API error with an actionable hint", async () => {
    stubFetch(jsonResponse({ status: "اعتبار کافی نیست" }, 400));

    await withClient(async (client) => {
      const result = await client.callTool({
        name: "melipayamak_send_sms",
        arguments: {
          receptor: "09121234567",
          message: "سلام",
          confirm: true,
        },
      });

      expect(result.isError).toBe(true);
      const text = textOf(result);
      expect(text).toContain("400");
      expect(text).toMatch(/credit/i);
      expect(text).not.toContain(API_KEY);
    });
  });

  it("reports a non-JSON response without leaking the key", async () => {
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
        name: "melipayamak_account_credit",
        arguments: {},
      });

      expect(result.isError).toBe(true);
      const text = textOf(result);
      expect(text).toMatch(/non-JSON/i);
      expect(text).not.toContain(API_KEY);
    });
  });

  it("reports an unexpected successful response", async () => {
    stubFetch(jsonResponse({ status: "OK" }));

    await withClient(async (client) => {
      const result = await client.callTool({
        name: "melipayamak_send_sms",
        arguments: {
          receptor: "09121234567",
          message: "سلام",
          confirm: true,
        },
      });

      expect(result.isError).toBe(true);
      expect(textOf(result)).toMatch(/unexpected response/i);
    });
  });

  it("does not retry a send after a network error and redacts the key", async () => {
    const fetchMock = stubFetchError(
      new Error(`connect ECONNREFUSED https://console.melipayamak.com/api/send/simple/${API_KEY}`),
    );

    await withClient(async (client) => {
      const result = await client.callTool({
        name: "melipayamak_send_sms",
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
      expect(text).not.toContain("09121234567");
    });

    // A POST send must not be retried automatically: that could send twice.
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("does not retry a send on HTTP 5xx", async () => {
    const fetchMock = stubFetch(jsonResponse({ status: "server error" }, 500));

    await withClient(async (client) => {
      const result = await client.callTool({
        name: "melipayamak_send_sms",
        arguments: {
          receptor: "09121234567",
          message: "سلام",
          confirm: true,
        },
      });

      expect(result.isError).toBe(true);
      const text = textOf(result);
      expect(text).toMatch(/may or may not have been sent/i);
      expect(text).toContain("500");
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("looks up delivery status", async () => {
    const fetchMock = stubFetch(jsonResponse(STATUS_RESPONSE));

    await withClient(async (client) => {
      const result = await client.callTool({
        name: "melipayamak_message_status",
        arguments: { rec_ids: "3741437414,3741537415" },
      });

      expect(result.isError).toBeFalsy();
      const data = jsonOf(result);
      expect(data.source).toBe("melipayamak-api");

      const results = data.results as Array<Record<string, unknown>>;
      expect(results[0]).toMatchObject({
        rec_id: 3741437414,
        status_code: 1,
        status_text: "رسیده به گوشی",
        status_meaning: "delivered to phone",
      });
      expect(results[1]).toMatchObject({
        rec_id: 3741537415,
        status_code: 200,
        status_meaning: "sent",
      });
    });

    const [url, init] = firstCall(fetchMock);
    expect(new URL(url).pathname).toBe(`/api/receive/status/${API_KEY}`);
    expect(init?.method).toBe("POST");
    expect(bodyOf(init)).toEqual({ recIds: [3741437414, 3741537415] });
  });

  it("rejects non-numeric delivery record ids before calling fetch", async () => {
    const fetchMock = stubFetch(jsonResponse(STATUS_RESPONSE));

    await withClient(async (client) => {
      const result = await client.callTool({
        name: "melipayamak_message_status",
        arguments: { rec_ids: "abc" },
      });

      expect(result.isError).toBe(true);
      expect(textOf(result)).toMatch(/recIds are numeric/i);
    });

    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("returns account credit in Rials and Tomans", async () => {
    const fetchMock = stubFetch(jsonResponse(CREDIT_RESPONSE));

    await withClient(async (client) => {
      const result = await client.callTool({
        name: "melipayamak_account_credit",
        arguments: {},
      });

      expect(result.isError).toBeFalsy();
      const data = jsonOf(result);
      expect(data.source).toBe("melipayamak-api");
      expect(typeof data.retrieved_at).toBe("string");
      expect(data.cached).toBe(false);

      const account = data.account as Record<string, unknown>;
      expect(account.credit_rials).toBe(37414);
      expect(account.credit_tomans).toBe(3741.4);
    });

    const [url, init] = firstCall(fetchMock);
    expect(new URL(url).pathname).toBe(`/api/receive/credit/${API_KEY}`);
    expect(init?.method).toBe("GET");
  });

  it("caches the read-only credit response for a short time", async () => {
    const fetchMock = stubFetch(jsonResponse(CREDIT_RESPONSE));

    await withClient(async (client) => {
      const first = await client.callTool({
        name: "melipayamak_account_credit",
        arguments: {},
      });
      const second = await client.callTool({
        name: "melipayamak_account_credit",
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

  it("retries a read-only request on HTTP 5xx", async () => {
    const fetchMock = stubFetch(jsonResponse({ status: "server error" }, 500));

    await withClient(async (client) => {
      const result = await client.callTool({
        name: "melipayamak_account_credit",
        arguments: {},
      });

      expect(result.isError).toBe(true);
      expect(textOf(result)).toMatch(/unavailable/i);
    });

    expect(fetchMock).toHaveBeenCalledTimes(3);
  });
});
