import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MockAlopeykAdapter } from "../src/adapters/mock.js";
import { RealAlopeykAdapter } from "../src/adapters/real.js";
import { AlopeykError, clearCache, fetchPrice, fetchProfile, searchPlaces } from "../src/client.js";
import { QuoteStore } from "../src/quotes.js";
import {
  handleCancelOrder,
  handleGetQuote,
  handleGetStatus,
  handleLoginStatus,
  handleRequestOrder,
  type ToolContext,
} from "../src/tools.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";

function fixture(name: string): unknown {
  return JSON.parse(
    readFileSync(fileURLToPath(new URL(`./fixtures/${name}`, import.meta.url)), "utf8"),
  ) as unknown;
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function textResponse(body: string, status = 200): Response {
  return new Response(body, { status, headers: { "content-type": "text/plain" } });
}

function json(result: CallToolResult): Record<string, unknown> {
  const text = result.content[0]?.text;
  if (typeof text !== "string") {
    throw new Error("Tool result did not contain text");
  }
  return JSON.parse(text) as Record<string, unknown>;
}

function text(result: CallToolResult): string {
  return result.content[0]?.text ?? "";
}

const fetchMock = vi.fn();

let savedToken: string | undefined;
let savedBackend: string | undefined;
let savedEnvironment: string | undefined;

beforeEach(() => {
  savedToken = process.env.ALOPEYK_TOKEN;
  savedBackend = process.env.ALOPEYK_BACKEND;
  savedEnvironment = process.env.ALOPEYK_ENVIRONMENT;
  delete process.env.ALOPEYK_BACKEND;
  delete process.env.ALOPEYK_ENVIRONMENT;
  process.env.ALOPEYK_TOKEN = "test-token-value";
  clearCache();
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  vi.useRealTimers();
  if (savedToken === undefined) {
    delete process.env.ALOPEYK_TOKEN;
  } else {
    process.env.ALOPEYK_TOKEN = savedToken;
  }
  if (savedBackend === undefined) {
    delete process.env.ALOPEYK_BACKEND;
  } else {
    process.env.ALOPEYK_BACKEND = savedBackend;
  }
  if (savedEnvironment === undefined) {
    delete process.env.ALOPEYK_ENVIRONMENT;
  } else {
    process.env.ALOPEYK_ENVIRONMENT = savedEnvironment;
  }
  vi.unstubAllGlobals();
});

function realContext(now: () => number = () => Date.now()): ToolContext {
  return {
    backend: "real",
    adapter: new RealAlopeykAdapter(),
    quotes: new QuoteStore({ now }),
    now,
  };
}

function mockContext(now: () => number = () => Date.now()): ToolContext {
  return {
    backend: "mock",
    adapter: new MockAlopeykAdapter({ now }),
    quotes: new QuoteStore({ now }),
    now,
  };
}

async function getRealQuote(ctx: ToolContext): Promise<Record<string, unknown>> {
  fetchMock.mockResolvedValueOnce(jsonResponse(fixture("price.json")));
  const result = await handleGetQuote(ctx, {
    origin: "35.7575,51.4100",
    destination: "35.7620,51.4200",
    vehicle: "motorbike",
  });
  expect(result.isError).toBeUndefined();
  return json(result);
}

describe("Alopeyk HTTP client", () => {
  it("requires ALOPEYK_TOKEN with an actionable error", async () => {
    delete process.env.ALOPEYK_TOKEN;
    await expect(
      fetchPrice({
        transportType: "motorbike",
        origin: { lat: 1, lng: 2 },
        destination: { lat: 3, lng: 4 },
      }),
    ).rejects.toThrow(/ALOPEYK_TOKEN is not set/i);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("calculates a price with the documented method, path, headers, and body", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(fixture("price.json")));

    const result = await fetchPrice({
      transportType: "motorbike",
      origin: { lat: 35.7575, lng: 51.41 },
      destination: { lat: 35.762, lng: 51.42 },
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("https://api.alopeyk.com/api/v2/orders/price/calc");
    expect(init.method).toBe("POST");
    expect((init.headers as Record<string, string>).Authorization).toBe("Bearer test-token-value");
    expect((init.headers as Record<string, string>)["X-Requested-With"]).toBe("XMLHttpRequest");
    expect((init.headers as Record<string, string>)["User-Agent"]).toContain("diyar-mcp/alopeyk");

    const body = JSON.parse(String(init.body)) as Record<string, unknown>;
    expect(body.transport_type).toBe("motorbike");
    expect(body.addresses).toEqual([
      { type: "origin", lat: "35.7575", lng: "51.41" },
      { type: "destination", lat: "35.762", lng: "51.42" },
    ]);

    expect(result.data).toMatchObject({
      price_toman: 45000,
      price_before_discount_toman: 45000,
      duration_seconds: 780,
      distance_meters: 5200,
      price_with_return_toman: 62000,
    });
    expect(Number.isNaN(Date.parse(result.retrieved_at))).toBe(false);
  });

  it("maps a 401 to an actionable token error without echoing the token", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse({ error: "unauthorized" }, 401));

    const error = await fetchPrice({
      transportType: "motorbike",
      origin: { lat: 1, lng: 2 },
      destination: { lat: 3, lng: 4 },
    }).catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(AlopeykError);
    expect((error as AlopeykError).status).toBe(401);
    expect((error as Error).message).toMatch(/ALOPEYK_TOKEN/);
    expect((error as Error).message).not.toContain("test-token-value");
  });

  it("parses location suggestions and caches identical searches", async () => {
    fetchMock.mockResolvedValue(jsonResponse(fixture("locations.json")));

    const first = await searchPlaces("Vanak");
    const second = await searchPlaces("Vanak");

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(first.data[0]).toEqual({
      title: "Vanak Square",
      region: "Vanak",
      city: "tehran",
      lat: 35.7575,
      lng: 51.41,
    });
    expect(second.data).toHaveLength(3);
    expect(second.retrieved_at).toBe(first.retrieved_at);
  });

  it("parses the account profile and masks the phone", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(fixture("profile.json")));

    const result = await fetchProfile();

    expect(result.data).toEqual({
      id: "123",
      name: "Test User",
      phone_masked: "0912***67",
      credit_toman: 500000,
    });
    expect(fetchMock.mock.calls[0]?.[0]).toContain("/show-profile?columns=*,credit");
  });

  it("retries a 429 once for the read-only price calculation", async () => {
    vi.useFakeTimers();
    fetchMock
      .mockResolvedValueOnce(new Response(null, { status: 429 }))
      .mockResolvedValueOnce(jsonResponse(fixture("price.json")));

    const promise = fetchPrice({
      transportType: "motorbike",
      origin: { lat: 35.7575, lng: 51.41 },
      destination: { lat: 35.762, lng: 51.42 },
    });
    await vi.runAllTimersAsync();
    const result = await promise;

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(result.data.price_toman).toBe(45000);
  });

  it("rejects a malformed price response", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse({ status: "success", object: {} }));

    await expect(
      fetchPrice({
        transportType: "motorbike",
        origin: { lat: 1, lng: 2 },
        destination: { lat: 3, lng: 4 },
      }),
    ).rejects.toThrow(/unexpected response/i);
  });

  it("rejects non-JSON error bodies", async () => {
    fetchMock.mockResolvedValueOnce(textResponse("<html>bad request</html>", 400));

    await expect(
      fetchPrice({
        transportType: "motorbike",
        origin: { lat: 1, lng: 2 },
        destination: { lat: 3, lng: 4 },
      }),
    ).rejects.toThrow(/non-JSON/i);
  });
});

describe("alopeyk_get_quote", () => {
  it("returns a quote id, Toman price, ETA, and expiry from the real adapter", async () => {
    const ctx = realContext();
    const quote = await getRealQuote(ctx);

    expect(quote.backend).toBe("real");
    expect(quote.source).toBe("alopeyk-api");
    expect(quote.quote_id).toMatch(/^q_[a-f0-9]{24}$/);
    expect(quote.price_toman).toBe(45000);
    expect(quote.currency).toBe("Toman");
    expect(quote.eta_minutes).toBe(13);
    expect(quote.eta_kind).toBe("trip_duration");
    expect(quote.distance_meters).toBe(5200);
    expect(quote.expires_in_seconds).toBe(300);
    expect(Number.isNaN(Date.parse(String(quote.expires_at)))).toBe(false);
    expect(quote.origin).toMatchObject({ lat: 35.7575, lng: 51.41 });
  });

  it("resolves an address through Alopeyk location search and flags ambiguity", async () => {
    const ctx = realContext();
    fetchMock
      .mockResolvedValueOnce(jsonResponse(fixture("locations.json")))
      .mockResolvedValueOnce(jsonResponse(fixture("price.json")));

    const result = await handleGetQuote(ctx, {
      origin: "Vanak",
      destination: "35.7620,51.4200",
      vehicle: "motorbike",
    });
    const quote = json(result);

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls[0]?.[0]).toContain(
      "https://api.alopeyk.com/api/v2/locations?input=Vanak",
    );
    expect(quote.origin).toMatchObject({
      lat: 35.7575,
      lng: 51.41,
      label: "Vanak Square",
      resolved_by: "alopeyk-locations",
      ambiguous: true,
    });
    const origin = quote.origin as { alternatives: unknown[] };
    expect(origin.alternatives).toHaveLength(2);
  });

  it("uses the mock backend by default and marks the result as simulated", async () => {
    const ctx = mockContext();
    const result = await handleGetQuote(ctx, {
      origin: "home",
      destination: "work",
      vehicle: "motorbike",
    });
    const quote = json(result);

    expect(result.isError).toBeUndefined();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(quote.backend).toBe("mock");
    expect(quote.source).toBe("mock:alopeyk");
    expect(Number(quote.price_toman)).toBeGreaterThan(0);
    expect(String((quote.notes as string[])[0])).toMatch(/mock backend/i);
  });
});

describe("alopeyk_request_order", () => {
  it("places one order after the exact price is confirmed", async () => {
    const ctx = realContext();
    const quote = await getRealQuote(ctx);
    fetchMock.mockResolvedValueOnce(jsonResponse(fixture("order.json")));

    const result = await handleRequestOrder(ctx, {
      quote_id: String(quote.quote_id),
      confirmed_price_toman: 45000,
    });
    const order = json(result);

    expect(result.isError).toBeUndefined();
    expect(fetchMock).toHaveBeenCalledTimes(2);
    const [url, init] = fetchMock.mock.calls[1] as [string, RequestInit];
    expect(url).toBe("https://api.alopeyk.com/api/v2/orders");
    expect(init.method).toBe("POST");
    const body = JSON.parse(String(init.body)) as Record<string, unknown>;
    expect(body.transport_type).toBe("motorbike");
    expect(body.addresses).toEqual([
      { type: "origin", lat: "35.7575", lng: "51.41" },
      { type: "destination", lat: "35.762", lng: "51.42" },
    ]);

    expect(order).toMatchObject({
      order_id: "300",
      status: "searching",
      quote_price_toman: 45000,
      price_toman: 45000,
      price_matches_quote: true,
      backend: "real",
    });
  });

  it("rejects a price mismatch without calling Alopeyk, then accepts the correct price", async () => {
    const ctx = realContext();
    const quote = await getRealQuote(ctx);

    const mismatch = await handleRequestOrder(ctx, {
      quote_id: String(quote.quote_id),
      confirmed_price_toman: 45001,
    });
    expect(mismatch.isError).toBe(true);
    expect(text(mismatch)).toMatch(/price mismatch/i);
    expect(text(mismatch)).toMatch(/Nothing was ordered/i);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    fetchMock.mockResolvedValueOnce(jsonResponse(fixture("order.json")));
    const accepted = await handleRequestOrder(ctx, {
      quote_id: String(quote.quote_id),
      confirmed_price_toman: 45000,
    });
    expect(accepted.isError).toBeUndefined();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("rejects an expired quote without calling Alopeyk", async () => {
    let now = 1_800_000_000_000;
    const ctx = realContext(() => now);
    const quote = await getRealQuote(ctx);

    now += 301_000;
    const result = await handleRequestOrder(ctx, {
      quote_id: String(quote.quote_id),
      confirmed_price_toman: 45000,
    });

    expect(result.isError).toBe(true);
    expect(text(result)).toMatch(/expired/i);
    expect(text(result)).toMatch(/Nothing was ordered/i);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("rejects a reused quote without placing a second order", async () => {
    const ctx = realContext();
    const quote = await getRealQuote(ctx);
    fetchMock.mockResolvedValueOnce(jsonResponse(fixture("order.json")));

    await handleRequestOrder(ctx, {
      quote_id: String(quote.quote_id),
      confirmed_price_toman: 45000,
    });
    const reused = await handleRequestOrder(ctx, {
      quote_id: String(quote.quote_id),
      confirmed_price_toman: 45000,
    });

    expect(reused.isError).toBe(true);
    expect(text(reused)).toMatch(/already used/i);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("does not retry on a network error and tells the agent to check status", async () => {
    const ctx = realContext();
    const quote = await getRealQuote(ctx);
    fetchMock.mockRejectedValueOnce(new TypeError("fetch failed"));

    const result = await handleRequestOrder(ctx, {
      quote_id: String(quote.quote_id),
      confirmed_price_toman: 45000,
    });

    expect(result.isError).toBe(true);
    expect(text(result)).toMatch(/was not retried/i);
    expect(text(result)).toMatch(/duplicate delivery|Check the Alopeyk panel/i);
    expect(fetchMock).toHaveBeenCalledTimes(2);

    const retry = await handleRequestOrder(ctx, {
      quote_id: String(quote.quote_id),
      confirmed_price_toman: 45000,
    });
    expect(retry.isError).toBe(true);
    expect(text(retry)).toMatch(/already used/i);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("does not retry on a 5xx and consumes the quote", async () => {
    const ctx = realContext();
    const quote = await getRealQuote(ctx);
    fetchMock.mockResolvedValueOnce(
      jsonResponse({ status: "fail", object: { message: "temporary", status: 503 } }, 503),
    );

    const result = await handleRequestOrder(ctx, {
      quote_id: String(quote.quote_id),
      confirmed_price_toman: 45000,
    });

    expect(result.isError).toBe(true);
    expect(text(result)).toMatch(/HTTP 503/i);
    expect(text(result)).toMatch(/not retried/i);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("does not invite a retry when a successful order response is unreadable", async () => {
    const ctx = realContext();
    const quote = await getRealQuote(ctx);
    fetchMock.mockResolvedValueOnce(jsonResponse({ status: "success", object: {} }));

    const result = await handleRequestOrder(ctx, {
      quote_id: String(quote.quote_id),
      confirmed_price_toman: 45000,
    });

    expect(result.isError).toBe(true);
    expect(text(result)).toMatch(/may already have been placed/i);
    expect(text(result)).toMatch(/Do not retry/i);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("reports a price difference after Alopeyk has already placed the order", async () => {
    const ctx = realContext();
    const quote = await getRealQuote(ctx);
    const differentPrice = structuredClone(fixture("order.json")) as {
      object: { price: number; final_price: number };
    };
    differentPrice.object.price = 47000;
    differentPrice.object.final_price = 47000;
    fetchMock.mockResolvedValueOnce(jsonResponse(differentPrice));

    const result = await handleRequestOrder(ctx, {
      quote_id: String(quote.quote_id),
      confirmed_price_toman: 45000,
    });
    const order = json(result);

    expect(result.isError).toBeUndefined();
    expect(order.price_matches_quote).toBe(false);
    expect(String((order.notes as string[]).join(" "))).toMatch(/already placed/i);
  });
});

describe("alopeyk_get_status", () => {
  it("reads the order with documented columns and masks courier contact data", async () => {
    const ctx = realContext();
    fetchMock.mockResolvedValueOnce(jsonResponse(fixture("status.json")));

    const result = await handleGetStatus(ctx, { order_id: "300" });
    const status = json(result);

    expect(result.isError).toBeUndefined();
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toContain("https://api.alopeyk.com/api/v2/orders/300?columns=");
    expect(url).toContain("courier_info");
    expect(url).toContain("eta_minimal");
    expect(init.method).toBe("GET");

    expect(status).toMatchObject({
      order_id: "300",
      status: "accepted",
      status_label: "Courier accepted the order",
      price_toman: 45000,
      progress: 0.2,
      next_address: { type: "destination", status: "pending" },
    });
    expect(status.courier).toMatchObject({
      name: "Test Courier",
      phone_masked: "0912***00",
      plate_number: "12 ب 345",
      vehicle: "Motorcycle",
    });
    expect(status.eta).toMatchObject({
      seconds: 420,
      minutes: 7,
      action: "pickup",
      distance_meters: 1800,
    });
    expect(JSON.stringify(status)).not.toContain("09120000000");
  });

  it("rejects a non-numeric real order id without a network call", async () => {
    const ctx = realContext();
    const result = await handleGetStatus(ctx, { order_id: "MOCK-1001" });

    expect(result.isError).toBe(true);
    expect(text(result)).toMatch(/numeric/i);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("alopeyk_cancel_order", () => {
  it("requires confirm: true and cancels without a retry", async () => {
    const ctx = realContext();
    fetchMock.mockResolvedValueOnce(jsonResponse(fixture("cancel.json")));

    const refused = await handleCancelOrder(ctx, { order_id: "300", confirm: false });
    expect(refused.isError).toBe(true);
    expect(text(refused)).toMatch(/confirm: true/i);
    expect(fetchMock).not.toHaveBeenCalled();

    const result = await handleCancelOrder(ctx, { order_id: "300", confirm: true });
    const cancel = json(result);

    expect(result.isError).toBeUndefined();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toContain("https://api.alopeyk.com/api/v2/orders/300/cancel?comment=");
    expect(init.method).toBe("GET");
    expect(cancel).toMatchObject({
      order_id: "300",
      status: "cancelled",
      cancelled: true,
      fee_toman: null,
      fee_source: "none_reported",
    });
  });

  it("does not retry a cancellation on a network error", async () => {
    const ctx = realContext();
    fetchMock.mockRejectedValueOnce(new TypeError("fetch failed"));

    const result = await handleCancelOrder(ctx, { order_id: "300", confirm: true });

    expect(result.isError).toBe(true);
    expect(text(result)).toMatch(/not retried/i);
    expect(text(result)).toMatch(/check alopeyk_get_status/i);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});

describe("alopeyk_login_status", () => {
  it("reports not logged in when ALOPEYK_TOKEN is missing", async () => {
    delete process.env.ALOPEYK_TOKEN;
    const ctx = realContext();

    const result = await handleLoginStatus(ctx);
    const status = json(result);

    expect(result.isError).toBeUndefined();
    expect(status).toMatchObject({
      backend: "real",
      logged_in: false,
      reason: "missing_token",
      token_source: "ALOPEYK_TOKEN",
    });
    expect(String(status.detail)).toMatch(/ALOPEYK_TOKEN/);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("reports a masked account when the token is accepted", async () => {
    const ctx = realContext();
    fetchMock.mockResolvedValueOnce(jsonResponse(fixture("profile.json")));

    const result = await handleLoginStatus(ctx);
    const status = json(result);

    expect(result.isError).toBeUndefined();
    expect(status).toMatchObject({
      logged_in: true,
      account: {
        id: "123",
        name: "Test User",
        phone_masked: "0912***67",
        credit_toman: 500000,
      },
      token_source: "ALOPEYK_TOKEN",
    });
    expect(text(result)).not.toContain("09121234567");
    expect(text(result)).not.toContain("test-token-value");
  });

  it("reports a rejected token without failing the status tool", async () => {
    const ctx = realContext();
    fetchMock.mockResolvedValueOnce(jsonResponse({ error: "unauthorized" }, 401));

    const result = await handleLoginStatus(ctx);
    const status = json(result);

    expect(result.isError).toBeUndefined();
    expect(status).toMatchObject({
      logged_in: false,
      reason: "token_rejected",
    });
    expect(String(status.detail)).toMatch(/ALOPEYK_TOKEN/);
  });

  it("reports the simulated account on the mock backend", async () => {
    const ctx = mockContext();
    const result = await handleLoginStatus(ctx);
    const status = json(result);

    expect(status).toMatchObject({
      backend: "mock",
      logged_in: true,
      token_source: "none",
      account: { id: "mock-account", name: "Mock Alopeyk account" },
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("mock backend end to end", () => {
  it("quotes, orders, tracks, and cancels without any network call", async () => {
    const ctx = mockContext();

    const quote = json(
      await handleGetQuote(ctx, {
        origin: "home",
        destination: "work",
        vehicle: "motorbike",
      }),
    );
    expect(quote.backend).toBe("mock");

    const orderResult = await handleRequestOrder(ctx, {
      quote_id: String(quote.quote_id),
      confirmed_price_toman: Number(quote.price_toman),
    });
    const order = json(orderResult);
    expect(order.order_id).toMatch(/^MOCK-/);
    expect(order.status).toBe("searching");

    const firstStatus = json(await handleGetStatus(ctx, { order_id: String(order.order_id) }));
    expect(firstStatus.status).toBe("searching");
    expect(firstStatus.courier).toBeNull();

    const secondStatus = json(await handleGetStatus(ctx, { order_id: String(order.order_id) }));
    expect(secondStatus.status).toBe("accepted");
    expect(secondStatus.courier).toMatchObject({
      name: "Mock Courier",
      phone_masked: "0912***00",
    });

    const cancelled = json(
      await handleCancelOrder(ctx, { order_id: String(order.order_id), confirm: true }),
    );
    expect(cancelled).toMatchObject({
      status: "cancelled",
      cancelled: true,
      fee_toman: 0,
      fee_source: "mock",
    });

    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("rejects a mock price mismatch without creating an order", async () => {
    const ctx = mockContext();
    const quote = json(
      await handleGetQuote(ctx, {
        origin: "home",
        destination: "work",
        vehicle: "motorbike",
      }),
    );

    const result = await handleRequestOrder(ctx, {
      quote_id: String(quote.quote_id),
      confirmed_price_toman: Number(quote.price_toman) + 1000,
    });

    expect(result.isError).toBe(true);
    expect(text(result)).toMatch(/price mismatch/i);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
