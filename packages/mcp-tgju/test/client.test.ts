import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  CACHE_TTL_MS,
  FEED_URL,
  TgjuError,
  clearCache,
  getCoins,
  getCrypto,
  getCurrency,
  getGold,
} from "../src/client.js";

interface FeedFixture {
  current: Record<string, Record<string, unknown>>;
}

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

function freshFeed(): FeedFixture {
  return structuredClone(currentFixture);
}

const currentFixture = fixture<FeedFixture>("current.json");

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

describe("tgju_get_currency", () => {
  it("returns the default major currencies in Toman with signed change", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(currentFixture));

    const result = await getCurrency({});

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(String(fetchMock.mock.calls[0]?.[0])).toBe(FEED_URL);

    const init = fetchMock.mock.calls[0]?.[1];
    expect(init?.method).toBe("GET");
    expect(init?.headers).toMatchObject({
      "User-Agent": "diyar-mcp/tgju (+https://github.com/Kia-Karami/Diyar)",
    });

    expect(result.kind).toBe("currency");
    expect(result.unit).toBe("Toman");
    expect(result.source).toBe(FEED_URL);
    expect(Number.isNaN(Date.parse(result.retrieved_at))).toBe(false);
    expect(result.missing).toEqual([]);
    expect(result.items).toHaveLength(12);

    const usd = result.items[0];
    expect(usd).toMatchObject({
      key: "USD",
      slug: "price_dollar_rl",
      name: "US Dollar",
      unit: "Toman",
      price: 287_930,
      change: 180,
      change_percent: 0.06,
      direction: "up",
      high: 293_000,
      low: 287_000,
      as_of: "2026-12-13T17:07:34+03:30",
    });
    expect(usd?.profile_url).toContain("price_dollar_rl");

    const eur = result.items.find((item) => item.key === "EUR");
    expect(eur?.price).toBe(316_180);
    expect(eur?.change).toBe(2_890);
  });

  it("returns raw Rial values when unit is rial", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(currentFixture));

    const result = await getCurrency({ currencies: ["USD", "IQD"], unit: "rial" });

    expect(result.unit).toBe("Rial");
    expect(result.items[0]).toMatchObject({
      key: "USD",
      unit: "Rial",
      price: 2_879_300,
      change: 1_800,
      high: 2_930_000,
      low: 2_870_000,
    });
    expect(result.items[1]).toMatchObject({ key: "IQD", price: 1_879, unit: "Rial" });
  });

  it("accepts codes, aliases, and Persian names, and deduplicates", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(currentFixture));

    const result = await getCurrency({ currencies: ["usd", "دلار", "EUR"] });

    expect(result.items.map((item) => item.key)).toEqual(["USD", "EUR"]);
  });

  it("rejects an unknown code before making a request", async () => {
    await expect(getCurrency({ currencies: ["XYZ"] })).rejects.toMatchObject({
      code: "invalid_input",
    });
    await expect(getCurrency({ currencies: ["XYZ"] })).rejects.toThrow(/Valid values: USD/);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("rejects an empty currency list", async () => {
    await expect(getCurrency({ currencies: [] })).rejects.toMatchObject({
      code: "invalid_input",
    });
  });

  it("reports items missing from the feed and still returns the rest", async () => {
    const feed = freshFeed();
    delete feed.current["price_try"];
    fetchMock.mockResolvedValueOnce(jsonResponse(feed));

    const result = await getCurrency({ currencies: ["USD", "TRY"] });

    expect(result.items.map((item) => item.key)).toEqual(["USD"]);
    expect(result.missing).toEqual(["TRY"]);
  });

  it("fails with a not-found error when every requested item is missing", async () => {
    const feed = freshFeed();
    delete feed.current["price_try"];
    fetchMock.mockResolvedValueOnce(jsonResponse(feed));

    const request = getCurrency({ currencies: ["TRY"] });
    await expect(request).rejects.toMatchObject({ code: "not_found" });
    await expect(request).rejects.toThrow(/did not include TRY.*Valid values: USD/s);
  });

  it("treats an unparseable price as a missing item", async () => {
    const feed = freshFeed();
    feed.current["price_dollar_rl"] = { ...feed.current["price_dollar_rl"], p: "not a number" };
    fetchMock.mockResolvedValueOnce(jsonResponse(feed));

    const result = await getCurrency({ currencies: ["USD", "EUR"] });

    expect(result.items.map((item) => item.key)).toEqual(["EUR"]);
    expect(result.missing).toEqual(["USD"]);
  });

  it("parses Persian digits, thousands separators, and stray tabs", async () => {
    const feed = freshFeed();
    feed.current["price_dollar_rl"] = {
      ...feed.current["price_dollar_rl"],
      p: "۲,۸۷۹,۳۰۰",
      d: "\t1,800",
      dp: "0.06",
    };
    fetchMock.mockResolvedValueOnce(jsonResponse(feed));

    const result = await getCurrency({ currencies: ["USD"], unit: "rial" });

    expect(result.items[0]?.price).toBe(2_879_300);
    expect(result.items[0]?.change).toBe(1_800);
  });

  it("rejects an unsupported unit when called directly", async () => {
    await expect(getCurrency({ currencies: ["USD"], unit: "dollar" })).rejects.toMatchObject({
      code: "invalid_input",
    });
  });
});

describe("tgju_get_gold", () => {
  it("returns every default gold item in Toman", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(currentFixture));

    const result = await getGold({});

    expect(result.kind).toBe("gold");
    expect(result.unit).toBe("Toman");
    expect(result.items.map((item) => item.key)).toEqual([
      "ounce",
      "gram18",
      "gram24",
      "mesghal",
      "gram17",
      "melted_wholesale",
      "melted_transfer",
    ]);

    const gram18 = result.items.find((item) => item.key === "gram18");
    expect(gram18).toMatchObject({
      price: 25_681_500,
      unit: "Toman",
      change: 80_800,
      change_percent: 0.32,
      direction: "up",
      as_of: "2026-12-13T17:07:30+03:30",
    });

    const mesghal = result.items.find((item) => item.key === "mesghal");
    expect(mesghal?.price).toBe(111_252_000);
  });

  it("derives the USD-quoted gold ounce into Toman and keeps the original quote", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(currentFixture));

    const result = await getGold({ items: ["ounce"], unit: "toman" });
    const ounce = result.items[0];

    expect(ounce?.price).toBeCloseTo((3_725.94 * 2_879_300) / 10, 2);
    expect(ounce).toMatchObject({
      key: "ounce",
      slug: "ons",
      unit: "Toman",
      derived: true,
      direction: "unchanged",
      as_of: "2026-12-12T00:00:00+03:30",
      quoted: {
        price: 3_725.94,
        unit: "USD",
        change: 0,
        change_percent: 0,
        as_of: "2026-12-12T00:00:00+03:30",
        rate_slug: "price_dollar_rl",
        rate_as_of: "2026-12-13T17:07:34+03:30",
      },
    });
    expect(ounce?.derivation).toContain("price_dollar_rl");
  });

  it("derives the ounce into Rial on request", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(currentFixture));

    const result = await getGold({ items: ["ons"], unit: "rial" });

    expect(result.items[0]?.price).toBe(10_728_099_042);
    expect(result.items[0]?.unit).toBe("Rial");
  });

  it("reports the ounce as missing when the USD rate is unavailable", async () => {
    const feed = freshFeed();
    delete feed.current["price_dollar_rl"];
    fetchMock.mockResolvedValueOnce(jsonResponse(feed));

    const result = await getGold({ items: ["ounce", "gram18"] });

    expect(result.items.map((item) => item.key)).toEqual(["gram18"]);
    expect(result.missing).toEqual(["ounce"]);
  });
});

describe("tgju_get_coins", () => {
  it("returns the five main coins with signed change", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(currentFixture));

    const result = await getCoins({});

    expect(result.kind).toBe("coin");
    expect(result.items.map((item) => item.key)).toEqual([
      "emami",
      "bahar",
      "half",
      "quarter",
      "gerami",
    ]);

    const emami = result.items.find((item) => item.key === "emami");
    expect(emami).toMatchObject({
      name: "Emami coin",
      name_fa: "سکه امامی",
      price: 258_395_000,
      change: 1_225_000,
      change_percent: 0.48,
      direction: "up",
    });

    const bahar = result.items.find((item) => item.key === "bahar");
    expect(bahar).toMatchObject({
      price: 252_060_000,
      change: -315_000,
      change_percent: -0.12,
      direction: "down",
    });

    const gerami = result.items.find((item) => item.key === "gerami");
    expect(gerami).toMatchObject({ price: 37_000_000, change: 0, direction: "unchanged" });
  });

  it("accepts Persian aliases and retail variants", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(currentFixture));

    const result = await getCoins({ items: ["سکه امامی", "half", "retail_quarter"] });

    expect(result.items.map((item) => item.key)).toEqual(["emami", "half", "retail_quarter"]);
    expect(result.items[2]?.slug).toBe("retail_rob");
  });
});

describe("tgju_get_crypto", () => {
  it("returns the default crypto symbols in Toman", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(currentFixture));

    const result = await getCrypto({});

    expect(result.kind).toBe("crypto");
    expect(result.items).toHaveLength(10);

    const btc = result.items.find((item) => item.key === "BTC");
    expect(btc).toMatchObject({
      slug: "crypto-bitcoin-irr",
      name: "Bitcoin",
      name_fa: "بیت‌کوین",
      price: 14_088_649_900,
      unit: "Toman",
      change: 66_819_800,
      change_percent: 0.48,
      direction: "up",
    });

    expect(result.items.find((item) => item.key === "ETH")?.price).toBe(434_912_390);
    expect(result.items.find((item) => item.key === "USDT")?.price).toBe(294_706);
  });

  it("accepts symbols, names, and Persian aliases", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(currentFixture));

    const result = await getCrypto({ symbols: ["btc", "بیت کوین", "usdt"], unit: "rial" });

    expect(result.items.map((item) => item.key)).toEqual(["BTC", "USDT"]);
    expect(result.items[0]?.price).toBe(140_886_499_000);
    expect(result.unit).toBe("Rial");
  });

  it("reports a symbol missing from the feed", async () => {
    const feed = freshFeed();
    delete feed.current["crypto-bitcoin-irr"];
    fetchMock.mockResolvedValueOnce(jsonResponse(feed));

    const result = await getCrypto({ symbols: ["BTC", "ETH"] });

    expect(result.items.map((item) => item.key)).toEqual(["ETH"]);
    expect(result.missing).toEqual(["BTC"]);
  });
});

describe("feed transport", () => {
  it("caches the feed for the cache TTL", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-13T00:00:00.000Z"));
    fetchMock.mockImplementation(() => Promise.resolve(jsonResponse(currentFixture)));

    const first = await getCurrency({ currencies: ["USD"] });
    const second = await getCurrency({ currencies: ["USD"] });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(second.retrieved_at).toBe(first.retrieved_at);
    expect(second.items[0]?.price).toBe(first.items[0]?.price);

    vi.advanceTimersByTime(CACHE_TTL_MS + 1);
    await getCurrency({ currencies: ["USD"] });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("retries a 429 twice with backoff, then succeeds", async () => {
    vi.useFakeTimers();
    fetchMock
      .mockResolvedValueOnce(new Response("", { status: 429 }))
      .mockResolvedValueOnce(new Response("", { status: 429 }))
      .mockResolvedValueOnce(jsonResponse(currentFixture));

    const pending = getCurrency({ currencies: ["USD"] });
    await vi.advanceTimersByTimeAsync(5_000);
    const result = await pending;

    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(result.items[0]?.price).toBe(287_930);
  });

  it("retries a 5xx twice with backoff, then succeeds", async () => {
    vi.useFakeTimers();
    fetchMock
      .mockResolvedValueOnce(new Response("", { status: 500 }))
      .mockResolvedValueOnce(new Response("", { status: 502 }))
      .mockResolvedValueOnce(jsonResponse(currentFixture));

    const pending = getCurrency({ currencies: ["USD"] });
    await vi.advanceTimersByTimeAsync(5_000);
    const result = await pending;

    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(result.items[0]?.price).toBe(287_930);
  });

  it("reports rate_limited after exhausting retries", async () => {
    vi.useFakeTimers();
    fetchMock.mockResolvedValue(new Response("", { status: 429 }));

    const assertion = expect(getCurrency({ currencies: ["USD"] })).rejects.toMatchObject({
      code: "rate_limited",
      status: 429,
    });
    await vi.advanceTimersByTimeAsync(10_000);
    await assertion;
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it("retries 5xx and reports server_error when it keeps failing", async () => {
    vi.useFakeTimers();
    fetchMock.mockResolvedValue(new Response("", { status: 503 }));

    const assertion = expect(getCurrency({ currencies: ["USD"] })).rejects.toMatchObject({
      code: "server_error",
      status: 503,
    });
    await vi.advanceTimersByTimeAsync(10_000);
    await assertion;
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it("reports malformed HTML as an invalid response", async () => {
    fetchMock.mockResolvedValueOnce(
      new Response("<!doctype html><html><body>blocked</body></html>", {
        status: 200,
        headers: { "content-type": "text/html" },
      }),
    );

    const request = getCurrency({ currencies: ["USD"] });
    await expect(request).rejects.toMatchObject({ code: "invalid_response" });
    await expect(request).rejects.toThrow(/non-JSON response/);
  });

  it("reports malformed JSON as an invalid response", async () => {
    fetchMock.mockResolvedValueOnce(
      new Response("{not json", {
        status: 200,
        headers: { "content-type": "application/json" },
      }),
    );

    const request = getCurrency({ currencies: ["USD"] });
    await expect(request).rejects.toMatchObject({ code: "invalid_response" });
    await expect(request).rejects.toThrow(/non-JSON response/);
  });

  it("reports a JSON response with the wrong shape", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse({ status: 200 }));

    await expect(getCurrency({ currencies: ["USD"] })).rejects.toMatchObject({
      code: "invalid_response",
    });
  });

  it("reports a network failure", async () => {
    fetchMock.mockRejectedValueOnce(new TypeError("fetch failed"));

    const request = getCurrency({ currencies: ["USD"] });
    await expect(request).rejects.toBeInstanceOf(TgjuError);
    await expect(request).rejects.toMatchObject({ code: "network_error" });
  });
});
