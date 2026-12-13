import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MAX_AMOUNT_TOMAN, PANEL_URL, rialToToman, tomanToRial } from "../src/client.js";
import { createServer } from "../src/index.js";

const MERCHANT_ID = "00000000-0000-4000-8000-000000000000";
const AUTHORITY = "A0000000000000000000000000000wwOGYpd";
const REQUEST_URL = "https://payment.zarinpal.com/pg/v4/payment/request.json";
const VERIFY_URL = "https://payment.zarinpal.com/pg/v4/payment/verify.json";
const UNVERIFIED_URL = "https://payment.zarinpal.com/pg/v4/payment/unVerified.json";

interface ToolReply {
  isError: boolean;
  text: string;
  json: Record<string, unknown> | null;
}

async function callTool(name: string, args: Record<string, unknown> = {}): Promise<ToolReply> {
  const server = createServer();
  const client = new Client({ name: "diyar-test", version: "0.0.0" });
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();

  await server.connect(serverTransport);
  await client.connect(clientTransport);

  try {
    const result = await client.callTool({ name, arguments: args });
    const blocks = result.content as Array<{ type: string; text?: string }>;
    const text = blocks.find((block) => block.type === "text")?.text ?? "";
    let json: Record<string, unknown> | null = null;
    if (result.isError !== true) {
      try {
        json = JSON.parse(text) as Record<string, unknown>;
      } catch {
        json = null;
      }
    }
    return { isError: result.isError === true, text, json };
  } finally {
    await client.close();
    await server.close();
  }
}

function mockFetch(payload: unknown, status = 200): ReturnType<typeof vi.fn> {
  const fetchMock = vi.fn(async () => {
    const body = typeof payload === "string" ? payload : JSON.stringify(payload);
    return new Response(body, {
      status,
      headers: { "content-type": "application/json" },
    });
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

function requestBody(fetchMock: ReturnType<typeof vi.fn>, call = 0): unknown {
  const init = fetchMock.mock.calls[call]?.[1] as RequestInit | undefined;
  return JSON.parse(String(init?.body)) as unknown;
}

beforeEach(() => {
  vi.stubEnv("ZARINPAL_MERCHANT_ID", MERCHANT_ID);
  vi.stubEnv("ZARINPAL_SANDBOX", "");
  vi.stubEnv("ZARINPAL_CALLBACK_URL", "");
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("amount conversion", () => {
  it("converts Toman to Rial and back", () => {
    expect(tomanToRial(1)).toBe(10);
    expect(tomanToRial(50_000)).toBe(500_000);
    expect(rialToToman(500_000)).toBe(50_000);
  });

  it("rejects zero, fractions, and amounts over the API limit", () => {
    expect(() => tomanToRial(0)).toThrow(/positive integer/);
    expect(() => tomanToRial(-1)).toThrow(/positive integer/);
    expect(() => tomanToRial(1.5)).toThrow(/positive integer/);
    expect(() => tomanToRial(MAX_AMOUNT_TOMAN + 1)).toThrow(/too large/);
  });
});

describe("zarinpal_create_payment", () => {
  it("creates a payment, sends Rial, and returns both amounts", async () => {
    const fetchMock = mockFetch({
      data: {
        code: 100,
        message: "Success",
        authority: AUTHORITY,
        fee_type: "Merchant",
        fee: 100,
      },
      errors: [],
    });

    const reply = await callTool("zarinpal_create_payment", {
      amount_toman: 50_000,
      description: "Order 123",
      callback_url: "https://example.com/callback",
      mobile: "09123456789",
      email: "buyer@example.com",
      order_id: "order-123",
    });

    expect(reply.isError).toBe(false);
    expect(reply.json).not.toBeNull();
    const out = reply.json ?? {};
    expect(out.authority).toBe(AUTHORITY);
    expect(out.payment_url).toBe(`https://payment.zarinpal.com/pg/StartPay/${AUTHORITY}`);
    expect(out.amount_toman).toBe(50_000);
    expect(out.amount_rial).toBe(500_000);
    expect(out.currency).toBe("IRR");
    expect(out.sandbox).toBe(false);
    expect(out.source).toBe("zarinpal-api");
    expect(out.source_url).toBe(REQUEST_URL);
    expect(typeof out.retrieved_at).toBe("string");
    expect(out.expires_note).toContain("single-use");
    expect(reply.text).not.toContain(MERCHANT_ID);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0]?.[0]).toBe(REQUEST_URL);
    expect(requestBody(fetchMock)).toEqual({
      merchant_id: MERCHANT_ID,
      amount: 500_000,
      currency: "IRR",
      description: "Order 123",
      callback_url: "https://example.com/callback",
      metadata: {
        mobile: "09123456789",
        email: "buyer@example.com",
        order_id: "order-123",
      },
    });
  });

  it("uses sandbox hosts when ZARINPAL_SANDBOX=true", async () => {
    vi.stubEnv("ZARINPAL_SANDBOX", "true");
    const sandboxAuthority = `S${AUTHORITY.slice(1)}`;
    const fetchMock = mockFetch({
      data: { code: 100, message: "Success", authority: sandboxAuthority },
      errors: [],
    });

    const reply = await callTool("zarinpal_create_payment", {
      amount_toman: 10_000,
      description: "Sandbox order",
      callback_url: "https://example.com/callback",
    });

    expect(reply.isError).toBe(false);
    expect(reply.json?.sandbox).toBe(true);
    expect(reply.json?.payment_url).toBe(
      `https://sandbox.zarinpal.com/pg/StartPay/${sandboxAuthority}`,
    );
    expect(fetchMock.mock.calls[0]?.[0]).toBe(
      "https://sandbox.zarinpal.com/pg/v4/payment/request.json",
    );
  });

  it("fails with an actionable error when the merchant id is missing", async () => {
    vi.stubEnv("ZARINPAL_MERCHANT_ID", "");
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    const reply = await callTool("zarinpal_create_payment", {
      amount_toman: 10_000,
      description: "No merchant",
      callback_url: "https://example.com/callback",
    });

    expect(reply.isError).toBe(true);
    expect(reply.text).toContain("ZARINPAL_MERCHANT_ID");
    expect(reply.text).toContain(PANEL_URL);
    expect(reply.text).toContain("restart");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("fails with an actionable error when no callback URL is available", async () => {
    const fetchMock = mockFetch({ data: { code: 100, authority: AUTHORITY } });

    const reply = await callTool("zarinpal_create_payment", {
      amount_toman: 10_000,
      description: "No callback",
    });

    expect(reply.isError).toBe(true);
    expect(reply.text).toContain("callback_url");
    expect(reply.text).toContain("ZARINPAL_CALLBACK_URL");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("falls back to ZARINPAL_CALLBACK_URL", async () => {
    vi.stubEnv("ZARINPAL_CALLBACK_URL", "https://example.com/env-callback");
    const fetchMock = mockFetch({
      data: { code: 100, message: "Success", authority: AUTHORITY },
      errors: [],
    });

    const reply = await callTool("zarinpal_create_payment", {
      amount_toman: 10_000,
      description: "Env callback",
    });

    expect(reply.isError).toBe(false);
    expect(requestBody(fetchMock)).toMatchObject({
      callback_url: "https://example.com/env-callback",
    });
  });

  it("surfaces Zarinpal API error codes", async () => {
    mockFetch({
      data: [],
      errors: [
        {
          code: -10,
          message: "Terminal is not valid, please check merchant_id or ip address.",
        },
      ],
    });

    const reply = await callTool("zarinpal_create_payment", {
      amount_toman: 10_000,
      description: "Bad terminal",
      callback_url: "https://example.com/callback",
    });

    expect(reply.isError).toBe(true);
    expect(reply.text).toContain("-10");
    expect(reply.text).toContain("Terminal is not valid");
    expect(reply.text).toContain("ZARINPAL_MERCHANT_ID");
    expect(reply.text).not.toContain(MERCHANT_ID);
  });
});

describe("zarinpal_verify_payment", () => {
  it("verifies a payment with the exact authority and amount", async () => {
    const fetchMock = mockFetch({
      data: {
        code: 100,
        message: "Success",
        ref_id: 201,
        card_pan: "6037-****-1234",
        card_hash: "card-hash",
        fee_type: "Merchant",
        fee: 100,
      },
      errors: [],
    });

    const reply = await callTool("zarinpal_verify_payment", {
      authority: AUTHORITY,
      amount_toman: 50_000,
      card_pan: "6037-****-1234",
      confirm: true,
    });

    expect(reply.isError).toBe(false);
    expect(reply.json?.verified).toBe(true);
    expect(reply.json?.already_verified).toBe(false);
    expect(reply.json?.code).toBe(100);
    expect(reply.json?.ref_id).toBe(201);
    expect(reply.json?.amount_toman).toBe(50_000);
    expect(reply.json?.amount_rial).toBe(500_000);
    expect(reply.json?.card_pan).toBe("6037-****-1234");
    expect(reply.json?.card_pan_matches).toBe(true);
    expect(reply.text).not.toContain(MERCHANT_ID);

    expect(fetchMock.mock.calls[0]?.[0]).toBe(VERIFY_URL);
    expect(requestBody(fetchMock)).toEqual({
      merchant_id: MERCHANT_ID,
      amount: 500_000,
      authority: AUTHORITY,
    });
  });

  it("reports an amount mismatch without marking it verified", async () => {
    mockFetch({
      data: {
        code: -50,
        message: "Session is not valid, amounts values is not the same.",
      },
      errors: [
        {
          code: -50,
          message: "Session is not valid, amounts values is not the same.",
        },
      ],
    });

    const reply = await callTool("zarinpal_verify_payment", {
      authority: AUTHORITY,
      amount_toman: 60_000,
      confirm: true,
    });

    expect(reply.isError).toBe(false);
    expect(reply.json?.verified).toBe(false);
    expect(reply.json?.already_verified).toBe(false);
    expect(reply.json?.code).toBe(-50);
    expect(reply.json?.message).toContain("not the same");
    expect(reply.json?.amount_toman).toBe(60_000);
    expect(reply.json?.amount_rial).toBe(600_000);
    expect(String(reply.json?.next_step)).toContain("exact amount_toman");
  });

  it("treats code 101 as already verified", async () => {
    mockFetch({
      data: {
        code: 101,
        message: "Verified",
        ref_id: 201,
        card_pan: "6037-****-1234",
      },
      errors: [],
    });

    const reply = await callTool("zarinpal_verify_payment", {
      authority: AUTHORITY,
      amount_toman: 50_000,
      confirm: true,
    });

    expect(reply.isError).toBe(false);
    expect(reply.json?.verified).toBe(true);
    expect(reply.json?.already_verified).toBe(true);
    expect(reply.json?.code).toBe(101);
  });

  it("refuses to verify without confirm: true and makes no request", async () => {
    const fetchMock = mockFetch({
      data: { code: 100, message: "Success", ref_id: 201 },
      errors: [],
    });

    const reply = await callTool("zarinpal_verify_payment", {
      authority: AUTHORITY,
      amount_toman: 50_000,
      confirm: false,
    });

    expect(reply.isError).toBe(true);
    expect(reply.text).toMatch(/confirm/i);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("refuses to verify when confirm is omitted", async () => {
    const fetchMock = mockFetch({
      data: { code: 100, message: "Success", ref_id: 201 },
      errors: [],
    });

    const reply = await callTool("zarinpal_verify_payment", {
      authority: AUTHORITY,
      amount_toman: 50_000,
    });

    expect(reply.isError).toBe(true);
    expect(reply.text).toMatch(/confirm/i);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("zarinpal_list_unverified", () => {
  it("lists unverified payments in both currencies and paginates locally", async () => {
    const authorities = Array.from({ length: 25 }, (_, index) => ({
      authority: `A${String(index).padStart(35, "0")}`,
      amount: 10_000 + index * 10,
      callback_url: "https://example.com/callback",
      referer: "https://example.com",
      date: "2026-12-13 10:00:00",
    }));
    const fetchMock = mockFetch({
      data: { code: 100, message: "Success", authorities },
      errors: [],
    });

    const reply = await callTool("zarinpal_list_unverified", { page: 2 });

    expect(reply.isError).toBe(false);
    expect(reply.json?.page).toBe(2);
    expect(reply.json?.page_size).toBe(20);
    expect(reply.json?.total_count).toBe(25);
    expect(reply.json?.total_pages).toBe(2);
    expect(reply.json?.count).toBe(5);
    const payments = reply.json?.payments as Array<Record<string, unknown>>;
    expect(payments).toHaveLength(5);
    expect(payments[0]?.authority).toBe(`A${"20".padStart(35, "0")}`);
    expect(payments[0]?.amount_rial).toBe(10_200);
    expect(payments[0]?.amount_toman).toBe(1_020);
    expect(reply.text).not.toContain(MERCHANT_ID);

    expect(fetchMock.mock.calls[0]?.[0]).toBe(UNVERIFIED_URL);
    // The docs list only merchant_id; no invented pagination field is sent.
    expect(requestBody(fetchMock)).toEqual({ merchant_id: MERCHANT_ID });
  });

  it("returns an empty page with a note past the end", async () => {
    mockFetch({
      data: { code: 100, message: "Success", authorities: [] },
      errors: [],
    });

    const reply = await callTool("zarinpal_list_unverified", { page: 3 });

    expect(reply.isError).toBe(false);
    expect(reply.json?.count).toBe(0);
    expect(String(reply.json?.page_note)).toContain("empty");
  });

  it("surfaces API errors", async () => {
    mockFetch({
      data: [],
      errors: [{ code: -12, message: "Too many attempts" }],
    });

    const reply = await callTool("zarinpal_list_unverified", {});

    expect(reply.isError).toBe(true);
    expect(reply.text).toContain("-12");
    expect(reply.text).toContain("Wait");
  });
});

describe("response handling", () => {
  it("fails cleanly on malformed JSON", async () => {
    mockFetch("<html>gateway maintenance</html>");

    const reply = await callTool("zarinpal_create_payment", {
      amount_toman: 10_000,
      description: "Malformed response",
      callback_url: "https://example.com/callback",
    });

    expect(reply.isError).toBe(true);
    expect(reply.text).toContain("not valid JSON");
    expect(reply.text).toContain("HTTP 200");
  });

  it("does not echo an API message as if it were success", async () => {
    mockFetch({
      data: { code: -41, message: "Maximum amount is 100 tons." },
      errors: [],
    });

    const reply = await callTool("zarinpal_verify_payment", {
      authority: AUTHORITY,
      amount_toman: 50_000,
      confirm: true,
    });

    expect(reply.isError).toBe(false);
    expect(reply.json?.verified).toBe(false);
    expect(reply.json?.code).toBe(-41);
  });
});

describe("zarinpal_get_gateway_info", () => {
  it("works during setup without a merchant id and never reveals it", async () => {
    vi.stubEnv("ZARINPAL_MERCHANT_ID", "");

    const reply = await callTool("zarinpal_get_gateway_info");

    expect(reply.isError).toBe(false);
    expect(reply.json?.configured).toBe(false);
    expect(reply.json?.mode).toBe("production");
    expect(reply.json?.amount_rule).toContain("amount_toman x 10");
    expect(reply.json?.max_amount_toman).toBe(MAX_AMOUNT_TOMAN);
    expect(reply.json?.panel_url).toBe(PANEL_URL);
    expect(reply.json?.flow).toBeInstanceOf(Array);
    expect(reply.text).not.toContain(MERCHANT_ID);
  });

  it("reports sandbox mode", async () => {
    vi.stubEnv("ZARINPAL_SANDBOX", "true");

    const reply = await callTool("zarinpal_get_gateway_info");

    expect(reply.isError).toBe(false);
    expect(reply.json?.sandbox).toBe(true);
    expect(reply.json?.mode).toBe("sandbox");
    const endpoints = reply.json?.endpoints as Record<string, string>;
    expect(endpoints.request).toBe("https://sandbox.zarinpal.com/pg/v4/payment/request.json");
  });
});
