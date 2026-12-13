import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  CACHE_TTL_MS,
  DigikalaError,
  SUGGESTIONS_ENDPOINT,
  SEARCH_ENDPOINT,
  clearCache,
  getPrice,
  getProduct,
  getSuggestions,
  parseProductId,
  productEndpoint,
  searchProducts,
  type SearchResult,
} from "../src/client.js";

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

const searchFixture = fixture<SearchResult>("search.json");
const productFixture = fixture<{ status: number; data: unknown }>("product.json");
const suggestionsFixture = fixture<{ status: number; data: unknown }>("suggestions.json");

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

describe("parseProductId", () => {
  it("accepts numeric ids, dkp URLs, and plain product URLs", () => {
    expect(parseProductId("17986495")).toBe(17986495);
    expect(parseProductId("https://www.digikala.com/product/dkp-17986495/گوشی-موبایل-اپل/")).toBe(
      17986495,
    );
    expect(parseProductId("https://www.digikala.com/product/17986495/")).toBe(17986495);
  });

  it("rejects non-Digikala URLs and malformed input", () => {
    expect(() => parseProductId("https://example.com/product/dkp-1/")).toThrow(DigikalaError);
    expect(() => parseProductId("not a product")).toThrow(/numeric Digikala product id/);
  });
});

describe("digikala_search_products", () => {
  it("maps a live-shaped search response and converts Rial to Toman", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(searchFixture));

    const result = await searchProducts({ query: "گوشی سامسونگ" });

    const called = new URL(String(fetchMock.mock.calls[0]?.[0]));
    expect(`${called.origin}${called.pathname}`).toBe(SEARCH_ENDPOINT);
    expect(called.searchParams.get("q")).toBe("گوشی سامسونگ");
    expect(called.searchParams.get("page")).toBe("1");
    expect(called.searchParams.get("sort")).toBe("22");

    expect(result.query).toBe("گوشی سامسونگ");
    expect(result.sort).toBe("relevance");
    expect(result.total_items).toBe(998);
    expect(result.total_pages).toBe(50);
    expect(result.source).toBe(SEARCH_ENDPOINT);
    expect(Number.isNaN(Date.parse(result.retrieved_at))).toBe(false);

    expect(result.products).toHaveLength(2);
    const first = result.products[0];
    expect(first?.id).toBe(20109389);
    expect(first?.title).toContain("Galaxy A07");
    expect(first?.price?.rial).toBe(429412000);
    expect(first?.price?.toman).toBe(42941200);
    expect(first?.price?.formatted).toBe("۴۲٬۹۴۱٬۲۰۰ تومان");
    expect(first?.price?.raw_formatted).toBe("429,412,000 ریال");
    expect(first?.price?.previous_toman).toBeNull();
    expect(first?.rating?.score).toBe(4.4);
    expect(first?.rating?.count).toBe(2677);
    expect(first?.availability).toBe("out_of_stock");
    expect(first?.available).toBe(false);
    expect(first?.url).toBe(
      "https://www.digikala.com/product/dkp-20109389/گوشی-موبایل-سامسونگ-مدل-galaxy-a07-دو-سیم-کارت-ظرفیت-64-گیگابایت-و-رم-4-گیگابایت",
    );

    const second = result.products[1];
    expect(second?.price?.toman).toBe(74629100);
    expect(second?.availability).toBe("in_stock");
    expect(second?.available).toBe(true);
  });

  it("sends page and sort ids understood by the API", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(searchFixture));

    await searchProducts({ query: "iphone", page: 2, sort: "price_asc" });

    const called = new URL(String(fetchMock.mock.calls[0]?.[0]));
    expect(called.searchParams.get("page")).toBe("2");
    expect(called.searchParams.get("sort")).toBe("20");
  });

  it("returns an empty list when Digikala finds nothing", async () => {
    const empty = structuredClone(searchFixture) as {
      data: { products: unknown[]; pager: { total_pages: number; total_items: number } };
    };
    empty.data.products = [];
    empty.data.pager = { total_pages: 0, total_items: 0 };
    fetchMock.mockResolvedValueOnce(jsonResponse(empty));

    const result = await searchProducts({ query: "zzzzzzzz" });

    expect(result.products).toEqual([]);
    expect(result.total_items).toBe(0);
    expect(result.total_pages).toBe(0);
  });

  it("caches a GET for 60 seconds", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-13T00:00:00.000Z"));
    fetchMock.mockImplementation(() => Promise.resolve(jsonResponse(searchFixture)));

    const first = await searchProducts({ query: "گوشی" });
    const second = await searchProducts({ query: "گوشی" });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(second.retrieved_at).toBe(first.retrieved_at);

    vi.advanceTimersByTime(CACHE_TTL_MS + 1);
    await searchProducts({ query: "گوشی" });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});

describe("digikala_get_product", () => {
  it("fetches a product by numeric id", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(productFixture));

    const product = await getProduct("17986495");

    expect(String(fetchMock.mock.calls[0]?.[0])).toBe(productEndpoint(17986495));
    expect(product.id).toBe(17986495);
    expect(product.title).toContain("iPhone 16");
    expect(product.brand).toBe("اپل");
    expect(product.brand_en).toBe("Apple");
    expect(product.category).toBe("گوشی موبایل");
    expect(product.price?.toman).toBe(353710000);
    expect(product.price?.formatted).toBe("۳۵۳٬۷۱۰٬۰۰۰ تومان");
    expect(product.price?.discount_percent).toBe(0);
    expect(product.availability).toBe("in_stock");
    expect(product.available).toBe(true);
    expect(product.rating?.score).toBe(4.6);
    expect(product.key_specs).toHaveLength(3);
    expect(product.key_specs[0]).toEqual({ title: "ریجن", value: "چین" });
    expect(product.specifications).toHaveLength(2);
    expect(product.specifications[0]?.title).toBe("مشخصات کلی");
    expect(product.url).toContain("/product/dkp-17986495/");
    expect(product.source).toBe(productEndpoint(17986495));
    expect(Number.isNaN(Date.parse(product.retrieved_at))).toBe(false);
  });

  it("extracts the product id from a full Digikala URL", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(productFixture));

    const product = await getProduct("https://www.digikala.com/product/dkp-17986495/some-slug/");

    expect(product.id).toBe(17986495);
    expect(String(fetchMock.mock.calls[0]?.[0])).toBe(productEndpoint(17986495));
  });

  it("turns a 404 into an actionable not-found error", async () => {
    fetchMock.mockResolvedValue(new Response("", { status: 404 }));

    await expect(getProduct("999999999")).rejects.toMatchObject({
      code: "not_found",
      status: 404,
    });
    await expect(getProduct("999999999")).rejects.toThrow(/Check the numeric product id/);
  });

  it("retries a 429 twice with backoff, then succeeds", async () => {
    vi.useFakeTimers();
    fetchMock
      .mockResolvedValueOnce(new Response("", { status: 429 }))
      .mockResolvedValueOnce(new Response("", { status: 429 }))
      .mockResolvedValueOnce(jsonResponse(productFixture));

    const pending = getProduct("17986495");
    await vi.advanceTimersByTimeAsync(5_000);
    const product = await pending;

    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(product.id).toBe(17986495);
  });

  it("reports a rate-limit error after exhausting retries", async () => {
    vi.useFakeTimers();
    fetchMock.mockResolvedValue(new Response("", { status: 429 }));

    const assertion = expect(getProduct("17986495")).rejects.toMatchObject({
      code: "rate_limited",
      status: 429,
    });
    await vi.advanceTimersByTimeAsync(5_000);
    await assertion;
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it("reports malformed JSON as an unexpected response", async () => {
    fetchMock.mockImplementation(() =>
      Promise.resolve(new Response("<html>not json</html>", { status: 200 })),
    );

    await expect(getProduct("17986495")).rejects.toMatchObject({
      code: "invalid_response",
    });
    await expect(getProduct("17986495")).rejects.toThrow(/non-JSON response/);
  });

  it("reports a response with the wrong shape", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse({ status: 200, data: {} }));

    await expect(getProduct("17986495")).rejects.toMatchObject({
      code: "invalid_response",
    });
  });
});

describe("digikala_get_price", () => {
  it("returns only the price-relevant fields", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(productFixture));

    const price = await getPrice("17986495");

    expect(price).toMatchObject({
      id: 17986495,
      availability: "in_stock",
      available: true,
    });
    expect(price.price?.toman).toBe(353710000);
    expect(price).not.toHaveProperty("key_specs");
    expect(price).not.toHaveProperty("specifications");
  });
});

describe("digikala_get_suggestions", () => {
  it("maps autocomplete suggestions and absolute URLs", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(suggestionsFixture));

    const result = await getSuggestions("گوشی");

    const called = new URL(String(fetchMock.mock.calls[0]?.[0]));
    expect(`${called.origin}${called.pathname}`).toBe(SUGGESTIONS_ENDPOINT);
    expect(called.searchParams.get("q")).toBe("گوشی");
    expect(result.suggestions).toHaveLength(3);
    expect(result.suggestions[0]?.text).toBe("گوشی سامسونگ");
    expect(result.suggestions[0]?.type).toBe("category");
    expect(result.suggestions[0]?.category).toBe("گوشی موبایل");
    expect(result.suggestions[0]?.url).toMatch(/^https:\/\/www\.digikala\.com\/search\//);
    expect(result.source).toBe(SUGGESTIONS_ENDPOINT);
  });
});
