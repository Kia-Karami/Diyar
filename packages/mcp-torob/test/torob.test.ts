import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  clearCache,
  comparePrices,
  extractPrk,
  getProduct,
  getSuggestions,
  normalizeQuery,
  searchProducts,
  setCacheTtlForTests,
  setRetryDelaysForTests,
  tomanFromText,
} from "../src/client.js";
import { createServer } from "../src/index.js";

const PRK = "60f90a56-f971-434b-a1de-fc602e629b53";
const OTHER_PRK = "30980a1d-927b-4944-b4ef-96bfd559b615";

function fixture(name: string): unknown {
  return JSON.parse(
    readFileSync(new URL(`./fixtures/${name}`, import.meta.url), "utf8"),
  ) as unknown;
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function html(body: string, status = 200): Response {
  return new Response(body, { status, headers: { "content-type": "text/html; charset=utf-8" } });
}

type FetchMock = ReturnType<typeof vi.fn>;

function stubFetch(...responses: Response[]): FetchMock {
  const mock = vi.fn();
  for (const response of responses) mock.mockResolvedValueOnce(response);
  vi.stubGlobal("fetch", mock);
  return mock;
}

function callUrl(mock: FetchMock, index: number): URL {
  const call = mock.mock.calls[index] as [string, RequestInit] | undefined;
  if (!call) throw new Error(`fetch call ${index} is missing`);
  return new URL(call[0]);
}

beforeEach(() => {
  clearCache();
  setCacheTtlForTests(120_000);
  setRetryDelaysForTests([0, 0]);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("Persian and price helpers", () => {
  it("parses Persian and Latin Toman strings", () => {
    expect(tomanFromText("۲۴٫۵۰۰٫۰۰۰ تومان")).toBe(24_500_000);
    expect(tomanFromText("از ۱۱۴٫۶۱۰٫۰۰۰ تومان")).toBe(114_610_000);
    expect(tomanFromText("۹۵,۸۰۰,۰۰۰")).toBe(95_800_000);
    expect(tomanFromText("ناموجود")).toBeNull();
    expect(tomanFromText(null)).toBeNull();
  });

  it("turns نیم‌فاصله into a space for the search index", () => {
    expect(normalizeQuery("لپ‌تاپ ایسر")).toBe("لپ تاپ ایسر");
  });

  it("extracts a prk from bare ids and torob.com URLs only", () => {
    expect(extractPrk(PRK)).toBe(PRK);
    expect(extractPrk(`https://torob.com/p/${PRK}/example-slug/`)).toBe(PRK);
    expect(extractPrk(`https://torob.com/p/${PRK}/`)).toBe(PRK);
    expect(
      extractPrk(`https://api.torob.com/v4/base-product/details/?search_id=x&prk=${PRK}`),
    ).toBe(PRK);
    expect(extractPrk(`https://evil.example/p/${PRK}/`)).toBeNull();
    expect(extractPrk("not a product id")).toBeNull();
  });
});

describe("torob_search_products", () => {
  it("returns compact products with Toman prices and shop counts", async () => {
    const fetchMock = stubFetch(json(fixture("search.json")));

    const result = await searchProducts("گوشی سامسونگ A55", 2);

    expect(result.page).toBe(2);
    expect(result.total_matches).toBe(1200);
    expect(result.has_next_page).toBe(false);
    expect(result.products).toHaveLength(3);
    expect(result.source).toContain("Torob");
    expect(result.retrieved_at).toMatch(/^\d{4}-\d{2}-\d{2}T/);

    const first = result.products[0]!;
    expect(first.prk).toBe(PRK);
    expect(first.title).toContain("A55");
    expect(first.price.min_toman).toBe(140_000_000);
    expect(first.price.max_toman).toBeNull();
    expect(first.price.raw).toBe("از ۱۴۰٫۰۰۰٫۰۰۰ تومان");
    expect(first.price.is_range).toBe(false);
    expect(first.price.is_from).toBe(true);
    expect(first.seller_count).toBe(15);
    expect(first.seller_count_text).toBe("در ۱۵ فروشگاه");
    expect(first.stock_status).toBeNull();
    expect(first.image_url).toContain("image.torob.com");
    expect(first.url).toBe(`https://torob.com/p/${PRK}/`);

    const second = result.products[1]!;
    expect(second.prk).toBe(OTHER_PRK);
    expect(second.seller_count).toBe(171);
    expect(second.price.min_toman).toBe(130_300_000);

    const used = result.products[2]!;
    expect(used.stock_status).toBe("کارکرده");
    expect(used.seller_count).toBe(6);

    const request = callUrl(fetchMock, 0);
    expect(request.pathname).toBe("/v4/base-product/search/");
    expect(request.searchParams.get("q")).toBe("گوشی سامسونگ A55");
    expect(request.searchParams.get("page")).toBe("1");
    expect(request.searchParams.get("size")).toBe("20");
    expect(request.searchParams.get("source")).toBe("next_desktop");
    expect(request.searchParams.get("sort")).toBe("");

    const init = (fetchMock.mock.calls[0] as [string, RequestInit])[1];
    const headers = new Headers(init.headers);
    expect(headers.get("user-agent")).toBe(
      "diyar-mcp/torob (+https://github.com/Kia-Karami/Diyar)",
    );
    expect(headers.get("accept")).toContain("application/json");
  });

  it("encodes Persian queries and spaces a نیم‌فاصله before sending", async () => {
    const fetchMock = stubFetch(json({ results: [], count: 0, next: null }));

    await searchProducts("لپ‌تاپ ایسر");

    const request = callUrl(fetchMock, 0);
    expect(request.searchParams.get("q")).toBe("لپ تاپ ایسر");
    expect(request.toString()).toContain("%D9%84%D9%BE");
  });

  it("handles empty results without inventing products", async () => {
    stubFetch(json({ results: [], count: 0, next: null, min_price: null, max_price: null }));

    const result = await searchProducts("محصولی که وجود ندارد");

    expect(result.products).toEqual([]);
    expect(result.total_matches).toBe(0);
    expect(result.note).toMatch(/no products/i);
  });

  it("caches identical GET requests for 120 seconds", async () => {
    const fetchMock = stubFetch(json(fixture("search.json")), json(fixture("search.json")));

    const first = await searchProducts("گوشی سامسونگ A55");
    const second = await searchProducts("گوشی سامسونگ A55");

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(second.retrieved_at).toBe(first.retrieved_at);

    await searchProducts("گوشی دیگر");
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});

describe("torob_get_product", () => {
  it("returns title, category, specs, price range, and seller counts", async () => {
    stubFetch(json(fixture("product.json")));

    const product = await getProduct({ prk: PRK });

    expect(product.prk).toBe(PRK);
    expect(product.title).toContain("سامسونگ");
    expect(product.category).toEqual({
      path: ["موبایل", "گوشی موبایل"],
      ids: ["105", "106"],
    });
    expect(product.specs).toContainEqual({ group: "مشخصات کلی", key: "برند", value: "سامسونگ" });
    expect(product.specs).toContainEqual({
      group: "مشخصات کلی",
      key: "رنگ",
      value: "آبی، مشکی",
    });
    expect(product.specs).toContainEqual({ group: "حافظه", key: "رم", value: "۸ گیگابایت" });
    expect(product.price_range).toEqual({
      min_toman: 140_000_000,
      max_toman: 152_000_000,
      raw: "از ۱۴۰٫۰۰۰٫۰۰۰ تومان",
      is_range: true,
      is_from: true,
    });
    expect(product.seller_count).toBe(3);
    expect(product.in_person_seller_count).toBe(1);
    expect(product.available).toBe(true);
    expect(product.url).toBe(`https://torob.com/p/${PRK}/`);
  });

  it("reuses the search_id learned from a search response", async () => {
    const fetchMock = stubFetch(json(fixture("search.json")), json(fixture("product.json")));

    await searchProducts("گوشی سامسونگ A55");
    await getProduct({ prk: PRK });

    const details = callUrl(fetchMock, 1);
    expect(details.pathname).toBe("/v4/base-product/details/");
    expect(details.searchParams.get("prk")).toBe(PRK);
    expect(details.searchParams.get("search_id")).toBe("fixture-search-1");
  });

  it("accepts a torob.com URL and falls back to its slug when the id alone is not enough", async () => {
    const fetchMock = stubFetch(
      json({ error: { message: "not found" } }, 404),
      json(fixture("search.json")),
      json(fixture("product.json")),
    );

    const product = await getProduct({
      url: `https://torob.com/p/${PRK}/گوشی-سامسونگ-a55/`,
    });

    expect(product.prk).toBe(PRK);
    expect(fetchMock).toHaveBeenCalledTimes(3);
    const search = callUrl(fetchMock, 1);
    expect(search.pathname).toBe("/v4/base-product/search/");
    expect(search.searchParams.get("q")).toBe("گوشی سامسونگ a55");
    const details = callUrl(fetchMock, 2);
    expect(details.searchParams.get("search_id")).toBe("fixture-search-1");
  });

  it("refuses mismatched prk and URL inputs before fetching", async () => {
    const fetchMock = stubFetch(json(fixture("product.json")));

    await expect(
      comparePrices({ prk: PRK, url: `https://torob.com/p/${OTHER_PRK}/other/` }),
    ).rejects.toThrow(/different products/i);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("torob_compare_prices", () => {
  it("lists every offer, sorts by price, and marks the cheapest available one", async () => {
    stubFetch(json(fixture("product.json")));

    const result = await comparePrices({ prk: PRK });

    expect(result.offer_count).toBe(4);
    expect(result.online_offer_count).toBe(3);
    expect(result.in_person_offer_count).toBe(1);
    expect(result.cheapest_offer?.shop_name).toBe("دیجی‌کالا");
    expect(result.cheapest_offer?.price_toman).toBe(140_000_000);
    expect(result.price_spread_toman).toBe(10_000_000);

    const first = result.offers[0]!;
    expect(first).toMatchObject({
      shop_name: "دیجی‌کالا",
      shop_id: "12345",
      city: "تهران",
      price_toman: 140_000_000,
      price_raw: "۱۴۰٫۰۰۰٫۰۰۰ تومان",
      available: true,
      channel: "online",
      is_cheapest: true,
      score: 4.8,
      votes: 1200,
      price_unreliable: false,
    });
    expect(first.url).toBe("https://torob.com/shop/12345/");

    const second = result.offers[1]!;
    expect(second.shop_name).toBe("فروشگاه نمونه");
    expect(second.price_toman).toBe(145_000_000);
    expect(second.is_ad).toBe(true);
    expect(second.price_unreliable).toBe(true);

    const inPerson = result.offers.find((offer) => offer.channel === "in_person");
    expect(inPerson?.price_toman).toBe(150_000_000);
    expect(inPerson?.available).toBe(true);
    expect(inPerson?.shop_open).toBe(true);
    expect(inPerson?.url).toBe("https://torob.com/shop/555/");

    const unavailable = result.offers.find((offer) => offer.shop_name === "فروشگاه ناموجود");
    expect(unavailable?.price_toman).toBeNull();
    expect(unavailable?.available).toBe(false);

    // Only one offer carries the cheapest flag.
    expect(result.offers.filter((offer) => offer.is_cheapest)).toHaveLength(1);
  });

  it("returns an explicit note when Torob has no offers", async () => {
    stubFetch(
      json({
        random_key: PRK,
        name1: "گوشی بدون فروشنده",
        price: 0,
        products_info: { result: [] },
      }),
    );

    const result = await comparePrices({ prk: PRK });

    expect(result.offers).toEqual([]);
    expect(result.cheapest_offer).toBeNull();
    expect(result.price_spread_toman).toBeNull();
    expect(result.note).toMatch(/no seller offers/i);
  });
});

describe("torob_get_suggestions", () => {
  it("returns deduplicated suggestions and drops business profiles", async () => {
    const fetchMock = stubFetch(json(fixture("suggestions.json")));

    const result = await getSuggestions("گوشی سامسونگ");

    expect(result.suggestions).toEqual([
      "گوشی سامسونگ a17",
      "گوشی سامسونگ a16",
      "گوشی سامسونگ a55",
    ]);
    expect(result.dropped_business_profiles).toBe(1);
    expect(result.suggestions.join(" ")).not.toContain("example.com");

    const request = callUrl(fetchMock, 0);
    expect(request.pathname).toBe("/suggestion2/");
    expect(request.searchParams.get("q")).toBe("گوشی سامسونگ");
    expect(request.searchParams.get("source")).toBe("next_desktop");
  });

  it("explains an empty suggestion list", async () => {
    stubFetch(json([]));

    const result = await getSuggestions("xxx");

    expect(result.suggestions).toEqual([]);
    expect(result.note).toMatch(/no suggestions/i);
  });
});

describe("HTTP failures", () => {
  it("surfaces a 404 with a next step", async () => {
    stubFetch(json({ error: { message: "not found" } }, 404));

    await expect(getProduct({ prk: PRK })).rejects.toThrow(/404/i);
  });

  it("retries 429 twice, then succeeds", async () => {
    const fetchMock = stubFetch(
      json({ error: "rate limited" }, 429),
      json({ error: "rate limited" }, 429),
      json(fixture("search.json")),
    );

    const result = await searchProducts("گوشی سامسونگ A55");

    expect(result.products).toHaveLength(3);
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it("retries a 5xx response, then succeeds", async () => {
    const fetchMock = stubFetch(json({ error: "boom" }, 503), json(fixture("search.json")));

    const result = await searchProducts("گوشی سامسونگ A55");

    expect(result.products).toHaveLength(3);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("stops after two retries and explains the rate limit", async () => {
    const fetchMock = stubFetch(
      json({ error: "rate limited" }, 429),
      json({ error: "rate limited" }, 429),
      json({ error: "rate limited" }, 429),
    );

    await expect(searchProducts("گوشی")).rejects.toThrow(/rate limiting|429/i);
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it("reports malformed JSON instead of returning partial data", async () => {
    stubFetch(html("<html><body>oops</body></html>", 200));

    await expect(searchProducts("گوشی")).rejects.toThrow(/malformed|non-JSON/i);
  });

  it("turns a 490 bot challenge into an actionable error", async () => {
    stubFetch(html("<html><title>آیا شما یک ربات هستید؟</title></html>", 490));

    await expect(searchProducts("گوشی")).rejects.toThrow(/bot challenge|490/i);
  });

  it("reports a network failure with a next step", async () => {
    const mock = vi.fn().mockRejectedValue(new TypeError("fetch failed"));
    vi.stubGlobal("fetch", mock);

    await expect(searchProducts("گوشی")).rejects.toThrow(/could not reach torob/i);
  });
});

describe("server", () => {
  it("creates the MCP server without opening stdio", () => {
    const server = createServer();
    expect(server).toBeDefined();
  });
});
