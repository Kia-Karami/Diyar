import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { redactSecrets } from "../src/client.js";
import { createServer } from "../src/index.js";

const PUSHE_TOKEN = "PUSHE_TEST_TOKEN_1234567890";
const CHABOK_TOKEN = "CHABOK_TEST_TOKEN_1234567890";
const PUSHE_APP_ID = "pushe-app-123";
const CHABOK_APP_ID = "chabokapp";
const TARGET = "device-abc-123";

type FetchMock = ReturnType<typeof vi.fn>;

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function textResponse(body: string, status = 200): Response {
  return new Response(body, {
    status,
    headers: { "content-type": "text/html" },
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
  const client = new Client({ name: "diyar-push-test", version: "0.0.0" });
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
  vi.stubEnv("PUSHE_TOKEN", PUSHE_TOKEN);
  vi.stubEnv("PUSHE_APP_ID", PUSHE_APP_ID);
  vi.stubEnv("CHABOK_TOKEN", CHABOK_TOKEN);
  vi.stubEnv("CHABOK_APP_ID", CHABOK_APP_ID);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("mcp-push", () => {
  it("lists the three push tools", async () => {
    await withClient(async (client) => {
      const listed = await client.listTools();
      expect(listed.tools.map((tool) => tool.name).sort()).toEqual([
        "push_provider_info",
        "push_send_notification",
        "push_validate_token",
      ]);
    });
  });

  it("broadcasts through Pushe's simple notification endpoint", async () => {
    const fetchMock = stubFetch(jsonResponse({ status: "ok" }));

    await withClient(async (client) => {
      const result = await client.callTool({
        name: "push_send_notification",
        arguments: {
          provider: "pushe",
          title: "عنوان",
          body: "متن اعلان",
          confirm: true,
        },
      });

      expect(result.isError).toBeFalsy();
      const data = jsonOf(result);
      expect(data.sent).toBe(true);
      expect(data.provider).toBe("pushe");
      expect(data.mode).toBe("broadcast");
      expect(data.broadcast).toBe(true);
      expect(data.target_type).toBe(null);
      expect(data.target_count).toBe(null);
      expect(data.source).toBe("pushe-api");
      expect(typeof data.retrieved_at).toBe("string");
      expect(String(data.broadcast_scope)).toContain("every user");
    });

    const [url, init] = firstCall(fetchMock);
    expect(url).toBe("https://api.pushe.co/v2/messaging/notifications/");
    expect(init?.method).toBe("POST");

    const headers = init?.headers as Record<string, string>;
    expect(headers.Authorization).toBe(`Token ${PUSHE_TOKEN}`);
    expect(headers["Content-Type"]).toBe("application/json");
    expect(headers["User-Agent"]).toContain("diyar-mcp/push");

    const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
    expect(body).toEqual({
      app_ids: PUSHE_APP_ID,
      data: { title: "عنوان", content: "متن اعلان" },
    });
  });

  it("sends a Pushe transactional notification to a custom_id target without echoing it", async () => {
    const fetchMock = stubFetch(jsonResponse({ accepted: true }));

    await withClient(async (client) => {
      const result = await client.callTool({
        name: "push_send_notification",
        arguments: {
          provider: "pushe",
          title: "سلام",
          body: "به دیار خوش آمدید",
          target: TARGET,
          confirm: true,
        },
      });

      expect(result.isError).toBeFalsy();
      const data = jsonOf(result);
      expect(data.mode).toBe("targeted");
      expect(data.broadcast).toBe(false);
      expect(data.target_type).toBe("custom_id");
      expect(data.target_count).toBe(1);
      expect(textOf(result)).not.toContain(TARGET);
    });

    const [url, init] = firstCall(fetchMock);
    expect(url).toBe("https://api.pushe.co/v2/messaging/rapid/");
    const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
    expect(body).toEqual({
      app_id: PUSHE_APP_ID,
      custom_id: [TARGET],
      data: { title: "سلام", content: "به دیار خوش آمدید" },
    });
  });

  it("broadcasts through Chabok notifyUsers with target {}", async () => {
    const fetchMock = stubFetch(jsonResponse({ count: 640 }));

    await withClient(async (client) => {
      const result = await client.callTool({
        name: "push_send_notification",
        arguments: {
          provider: "chabok",
          title: "نسخه جدید",
          body: "نسخه جدید اپلیکیشن رسید!",
          confirm: true,
        },
      });

      expect(result.isError).toBeFalsy();
      const data = jsonOf(result);
      expect(data.mode).toBe("broadcast");
      expect(data.broadcast).toBe(true);
      expect(String(data.broadcast_scope)).toContain("target {}");
      expect(data.response).toEqual({ count: 640 });
    });

    const [url, init] = firstCall(fetchMock);
    const parsedUrl = new URL(url);
    expect(parsedUrl.host).toBe(`${CHABOK_APP_ID}.push.adpdigital.com`);
    expect(parsedUrl.pathname).toBe("/api/push/notifyUsers");
    expect(parsedUrl.searchParams.get("access_token")).toBe(CHABOK_TOKEN);

    const headers = init?.headers as Record<string, string>;
    expect(headers["Content-Type"]).toBe("application/json");

    const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
    expect(body).toEqual({
      target: {},
      content: "نسخه جدید اپلیکیشن رسید!",
      notification: { title: "نسخه جدید", body: "نسخه جدید اپلیکیشن رسید!" },
    });
  });

  it("sends a Chabok notification to one userId without echoing it", async () => {
    const fetchMock = stubFetch(jsonResponse({ count: 1 }));

    await withClient(async (client) => {
      const result = await client.callTool({
        name: "push_send_notification",
        arguments: {
          provider: "chabok",
          title: "سفارش",
          body: "سفارش شما ثبت شد",
          target: TARGET,
          confirm: true,
        },
      });

      expect(result.isError).toBeFalsy();
      const data = jsonOf(result);
      expect(data.mode).toBe("targeted");
      expect(data.target_type).toBe("user_id");
      expect(data.target_count).toBe(1);
      expect(textOf(result)).not.toContain(TARGET);
    });

    const [url, init] = firstCall(fetchMock);
    const parsedUrl = new URL(url);
    expect(parsedUrl.pathname).toBe("/api/push/notifyUser");
    expect(parsedUrl.searchParams.get("access_token")).toBe(CHABOK_TOKEN);

    const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
    expect(body).toEqual({
      userId: TARGET,
      content: "سفارش شما ثبت شد",
      notification: { title: "سفارش", body: "سفارش شما ثبت شد" },
    });
  });

  it("rejects a missing confirm argument before calling fetch", async () => {
    const fetchMock = stubFetch(jsonResponse({ status: "ok" }));

    await withClient(async (client) => {
      let result: unknown;
      try {
        result = await client.callTool({
          name: "push_send_notification",
          arguments: {
            provider: "pushe",
            title: "عنوان",
            body: "متن",
          },
        });
      } catch (error) {
        result = error;
      }

      expect(fetchMock).not.toHaveBeenCalled();

      if (result instanceof Error) {
        expect(result.message).toMatch(/confirm|invalid|required/i);
      } else {
        expect((result as { isError?: boolean }).isError).toBe(true);
        expect(textOf(result)).toMatch(/confirm|invalid|required/i);
      }
    });
  });

  it("rejects confirm: false before calling fetch", async () => {
    const fetchMock = stubFetch(jsonResponse({ status: "ok" }));

    await withClient(async (client) => {
      const result = await client.callTool({
        name: "push_send_notification",
        arguments: {
          provider: "pushe",
          title: "عنوان",
          body: "متن",
          confirm: false,
        },
      });

      expect(result.isError).toBe(true);
      expect(fetchMock).not.toHaveBeenCalled();
    });
  });

  it("returns an actionable error when PUSHE_TOKEN is missing, without calling fetch", async () => {
    vi.stubEnv("PUSHE_TOKEN", "");
    const fetchMock = stubFetch(jsonResponse({ status: "ok" }));

    await withClient(async (client) => {
      const result = await client.callTool({
        name: "push_send_notification",
        arguments: {
          provider: "pushe",
          title: "عنوان",
          body: "متن",
          confirm: true,
        },
      });

      expect(result.isError).toBe(true);
      const text = textOf(result);
      expect(text).toContain("PUSHE_TOKEN");
      expect(text).toContain("console.pushe.co");
      expect(fetchMock).not.toHaveBeenCalled();
    });
  });

  it("returns an actionable error when CHABOK_TOKEN is missing, without calling fetch", async () => {
    vi.stubEnv("CHABOK_TOKEN", "");
    const fetchMock = stubFetch(jsonResponse({ count: 1 }));

    await withClient(async (client) => {
      const result = await client.callTool({
        name: "push_send_notification",
        arguments: {
          provider: "chabok",
          title: "عنوان",
          body: "متن",
          confirm: true,
        },
      });

      expect(result.isError).toBe(true);
      const text = textOf(result);
      expect(text).toContain("CHABOK_TOKEN");
      expect(text).toContain("chabok-docs");
      expect(fetchMock).not.toHaveBeenCalled();
    });
  });

  it("returns an error when the app id environment variable is missing", async () => {
    vi.stubEnv("PUSHE_APP_ID", "");
    const fetchMock = stubFetch(jsonResponse({ status: "ok" }));

    await withClient(async (client) => {
      const result = await client.callTool({
        name: "push_send_notification",
        arguments: {
          provider: "pushe",
          title: "عنوان",
          body: "متن",
          confirm: true,
        },
      });

      expect(result.isError).toBe(true);
      expect(textOf(result)).toContain("PUSHE_APP_ID");
      expect(fetchMock).not.toHaveBeenCalled();
    });
  });

  it("rejects an unsafe Chabok app id before calling fetch", async () => {
    vi.stubEnv("CHABOK_APP_ID", "bad.example.com");
    const fetchMock = stubFetch(jsonResponse({ count: 1 }));

    await withClient(async (client) => {
      const result = await client.callTool({
        name: "push_send_notification",
        arguments: {
          provider: "chabok",
          title: "عنوان",
          body: "متن",
          confirm: true,
        },
      });

      expect(result.isError).toBe(true);
      expect(textOf(result)).toContain("CHABOK_APP_ID");
      expect(fetchMock).not.toHaveBeenCalled();
    });
  });

  it("reports a Pushe 401 as an invalid token and does not retry", async () => {
    const fetchMock = stubFetch(jsonResponse({ detail: "invalid" }, 401));

    await withClient(async (client) => {
      const result = await client.callTool({
        name: "push_send_notification",
        arguments: {
          provider: "pushe",
          title: "عنوان",
          body: "متن",
          confirm: true,
        },
      });

      expect(result.isError).toBe(true);
      const text = textOf(result);
      expect(text).toContain("401");
      expect(text).toContain("PUSHE_TOKEN");
      expect(text).not.toContain(PUSHE_TOKEN);
      expect(fetchMock).toHaveBeenCalledTimes(1);
    });
  });

  it("reports a Chabok 403 as an invalid token without leaking the token", async () => {
    const fetchMock = stubFetch(jsonResponse({ message: "forbidden" }, 403));

    await withClient(async (client) => {
      const result = await client.callTool({
        name: "push_send_notification",
        arguments: {
          provider: "chabok",
          title: "عنوان",
          body: "متن",
          target: TARGET,
          confirm: true,
        },
      });

      expect(result.isError).toBe(true);
      const text = textOf(result);
      expect(text).toContain("403");
      expect(text).toContain("CHABOK_TOKEN");
      expect(text).not.toContain(CHABOK_TOKEN);
      expect(text).not.toContain(TARGET);
      expect(fetchMock).toHaveBeenCalledTimes(1);
    });
  });

  it("reports 429 without retrying", async () => {
    const fetchMock = stubFetch(jsonResponse({ detail: "rate limited" }, 429));

    await withClient(async (client) => {
      const result = await client.callTool({
        name: "push_send_notification",
        arguments: {
          provider: "pushe",
          title: "عنوان",
          body: "متن",
          confirm: true,
        },
      });

      expect(result.isError).toBe(true);
      const text = textOf(result);
      expect(text).toContain("429");
      expect(text).toMatch(/rate-limited/i);
      expect(fetchMock).toHaveBeenCalledTimes(1);
    });
  });

  it("does not retry a 5xx and warns that the notification may have been accepted", async () => {
    const fetchMock = stubFetch(jsonResponse({ error: "server" }, 500));

    await withClient(async (client) => {
      const result = await client.callTool({
        name: "push_send_notification",
        arguments: {
          provider: "chabok",
          title: "عنوان",
          body: "متن",
          confirm: true,
        },
      });

      expect(result.isError).toBe(true);
      const text = textOf(result);
      expect(text).toContain("500");
      expect(text).toContain("may or may not have been accepted");
      expect(fetchMock).toHaveBeenCalledTimes(1);
    });
  });

  it("treats a redirect as an error instead of following it", async () => {
    const fetchMock = stubFetch(
      new Response(null, { status: 302, headers: { location: "https://example.invalid/" } }),
    );

    await withClient(async (client) => {
      const result = await client.callTool({
        name: "push_send_notification",
        arguments: {
          provider: "pushe",
          title: "عنوان",
          body: "متن",
          confirm: true,
        },
      });

      expect(result.isError).toBe(true);
      expect(textOf(result)).toContain("302");
      expect(fetchMock).toHaveBeenCalledTimes(1);
      const [, init] = firstCall(fetchMock);
      expect(init?.redirect).toBe("manual");
    });
  });

  it("does not retry a network error and tells the agent to check the panel", async () => {
    const fetchMock = stubFetchError(new Error("socket hang up"));

    await withClient(async (client) => {
      const result = await client.callTool({
        name: "push_send_notification",
        arguments: {
          provider: "pushe",
          title: "عنوان",
          body: "متن",
          confirm: true,
        },
      });

      expect(result.isError).toBe(true);
      const text = textOf(result);
      expect(text).toContain("may or may not have been accepted");
      expect(text).toContain("panel");
      expect(fetchMock).toHaveBeenCalledTimes(1);
    });
  });

  it("treats a 2xx non-JSON response as accepted but marks it malformed", async () => {
    stubFetch(textResponse("<html>accepted</html>", 202));

    await withClient(async (client) => {
      const result = await client.callTool({
        name: "push_send_notification",
        arguments: {
          provider: "pushe",
          title: "عنوان",
          body: "متن",
          confirm: true,
        },
      });

      expect(result.isError).toBeFalsy();
      const data = jsonOf(result);
      expect(data.sent).toBe(true);
      expect(data.http_status).toBe(202);
      expect(data.malformed_response).toBe(true);
      expect(data.response).toBe(null);
    });
  });

  it("reports a non-2xx non-JSON response as a send error", async () => {
    const fetchMock = stubFetch(textResponse("<html>bad gateway</html>", 502));

    await withClient(async (client) => {
      const result = await client.callTool({
        name: "push_send_notification",
        arguments: {
          provider: "chabok",
          title: "عنوان",
          body: "متن",
          confirm: true,
        },
      });

      expect(result.isError).toBe(true);
      expect(textOf(result)).toContain("502");
      expect(fetchMock).toHaveBeenCalledTimes(1);
    });
  });

  it("redacts secrets and access_token values from text", () => {
    const text = `token=${PUSHE_TOKEN} url=https://api.example/push?access_token=${CHABOK_TOKEN}&x=1`;
    const redacted = redactSecrets(text, [PUSHE_TOKEN, CHABOK_TOKEN]);

    expect(redacted).not.toContain(PUSHE_TOKEN);
    expect(redacted).not.toContain(CHABOK_TOKEN);
    expect(redacted).toContain("[REDACTED]");
    expect(redacted).toContain("access_token=[REDACTED]");
  });

  it("redacts secrets echoed in a provider response", async () => {
    stubFetch(jsonResponse({ echo: CHABOK_TOKEN, id: TARGET, count: 1 }));

    await withClient(async (client) => {
      const result = await client.callTool({
        name: "push_send_notification",
        arguments: {
          provider: "chabok",
          title: "عنوان",
          body: "متن",
          target: TARGET,
          confirm: true,
        },
      });

      expect(result.isError).toBeFalsy();
      const text = textOf(result);
      expect(text).not.toContain(CHABOK_TOKEN);
      expect(text).not.toContain(TARGET);
      expect(text).toContain("[REDACTED]");
    });
  });

  it("describes both providers without revealing token values", async () => {
    await withClient(async (client) => {
      const result = await client.callTool({
        name: "push_provider_info",
        arguments: {},
      });

      expect(result.isError).toBeFalsy();
      const text = textOf(result);
      expect(text).not.toContain(PUSHE_TOKEN);
      expect(text).not.toContain(CHABOK_TOKEN);

      const data = jsonOf(result);
      const providers = data.providers as Array<Record<string, unknown>>;
      expect(providers.map((item) => item.provider)).toEqual(["pushe", "chabok"]);
      expect(providers[0]?.token_configured).toBe(true);
      expect(providers[0]?.app_id_configured).toBe(true);
      expect(providers[1]?.endpoints).toBeTruthy();
    });
  });

  it("reports missing configuration in provider info without failing", async () => {
    vi.stubEnv("PUSHE_TOKEN", "");

    await withClient(async (client) => {
      const result = await client.callTool({
        name: "push_provider_info",
        arguments: { provider: "pushe" },
      });

      expect(result.isError).toBeFalsy();
      const data = jsonOf(result);
      const providers = data.providers as Array<Record<string, unknown>>;
      expect(providers[0]?.token_configured).toBe(false);
      expect(providers[0]?.missing_env).toContain("PUSHE_TOKEN");
    });
  });

  it("validates configuration locally without calling fetch", async () => {
    const fetchMock = stubFetch(jsonResponse({ status: "ok" }));

    await withClient(async (client) => {
      const result = await client.callTool({
        name: "push_validate_token",
        arguments: { provider: "chabok" },
      });

      expect(result.isError).toBeFalsy();
      const data = jsonOf(result);
      expect(data.ready).toBe(true);
      expect(data.remote_checked).toBe(false);
      expect(data.notification_sent).toBe(false);
      expect(String(data.note)).toContain("No notification was sent");
      expect(fetchMock).not.toHaveBeenCalled();
    });
  });

  it("fails token validation clearly when the token is missing", async () => {
    vi.stubEnv("CHABOK_TOKEN", "");
    const fetchMock = stubFetch(jsonResponse({ count: 1 }));

    await withClient(async (client) => {
      const result = await client.callTool({
        name: "push_validate_token",
        arguments: { provider: "chabok" },
      });

      expect(result.isError).toBe(true);
      expect(textOf(result)).toContain("CHABOK_TOKEN");
      expect(fetchMock).not.toHaveBeenCalled();
    });
  });
});
