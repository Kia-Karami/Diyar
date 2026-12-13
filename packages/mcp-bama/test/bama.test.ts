import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  BamaError,
  clearCache,
  computeStats,
  extractListingId,
  getCar,
  getPrice,
  listBrands,
  parseMileage,
  parseToman,
  resolveLocation,
  sanitizeText,
  searchCars,
} from "../src/client.js";
import { handleGetCar, handleGetPrice, handleListBrands, handleSearchCars } from "../src/tools.js";

function fixture(name: string): unknown {
  return JSON.parse(
    readFileSync(fileURLToPath(new URL(`./fixtures/${name}`, import.meta.url)), "utf8"),
  ) as unknown;
}

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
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

const fetchMock = vi.fn();

beforeEach(() => {
  clearCache();
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

interface Call {
  url: string;
  init: RequestInit;
}

function calls(): Call[] {
  return fetchMock.mock.calls.map((call) => {
    const [url, init] = call as [string, RequestInit];
    return { url, init };
  });
}

function callUrl(index: number): URL {
  return new URL(calls()[index]?.url ?? "");
}

function routeFetch(routes: Array<[string, () => Response]>): void {
  fetchMock.mockImplementation((input: string) => {
    for (const [needle, build] of routes) {
      if (input.includes(needle)) {
        return Promise.resolve(build());
      }
    }
    return Promise.resolve(jsonResponse({ status: false, errors: ["unexpected URL"] }, 500));
  });
}

function standardRoutes(searchBody: unknown = fixture("search.json")): void {
  routeFetch([
    ["/cad/api/filter/vehicle", () => jsonResponse(fixture("filter.json"))],
    ["/gen/api/filters/region", () => jsonResponse(fixture("region.json"))],
    ["/cad/api/price/detail", () => jsonResponse(fixture("price.json"))],
    ["/cad/api/detail/", () => jsonResponse(fixture("detail.json"))],
    ["/cad/api/search", () => jsonResponse(searchBody)],
  ]);
}

describe("parsing and text safety", () => {
  it("parses Toman prices with separators and Persian digits", () => {
    expect(parseToman("5,200,000,000")).toBe(5_200_000_000);
    expect(parseToman("‏۱۰,۹۰۰,۰۰۰,۰۰۰ تومان")).toBe(10_900_000_000);
    expect(parseToman("0")).toBe(0);
    expect(parseToman("تماس بگیرید")).toBeUndefined();
    expect(parseToman(undefined)).toBeUndefined();
  });

  it("parses mileage, including zero-kilometre cars", () => {
    expect(parseMileage("80,000 km")).toBe(80_000);
    expect(parseMileage("۲۹,۵۰۰ km")).toBe(29_500);
    expect(parseMileage("صفر کیلومتر")).toBe(0);
    expect(parseMileage(undefined)).toBeUndefined();
  });

  it("removes phone numbers, e-mail, links and address lines", () => {
    const cleaned = sanitizeText(
      "خودرو سالم\nآدرس: تهران، خیابان نمونه، پلاک ۱۲\nتماس: ۰۹۱۲۳۴۵۶۷۸۹\ntest@example.com\nhttps://t.me/sample",
    );
    expect(cleaned).not.toContain("۰۹۱۲۳۴۵۶۷۸۹");
    expect(cleaned).not.toContain("test@example.com");
    expect(cleaned).not.toContain("t.me/sample");
    expect(cleaned).not.toContain("خیابان نمونه");
    expect(cleaned).toContain("[address removed]");
    expect(cleaned).toContain("خودرو سالم");
  });

  it("computes a robust price summary", () => {
    expect(computeStats([10, 20, 30])).toEqual({
      count: 3,
      min_toman: 10,
      max_toman: 30,
      median_toman: 20,
      average_toman: 20,
    });
    expect(computeStats([10, 20, 30, 40])?.median_toman).toBe(25);
    expect(computeStats([])).toBeNull();
    expect(computeStats([0, 0])).toBeNull();
  });
});

describe("searchCars", () => {
  it("maps a page of listings and sends brand, model, year, price, city and page filters", async () => {
    standardRoutes();

    const result = await searchCars({
      brand: "jac",
      model: "s5",
      year_from: 1400,
      year_to: 1402,
      price_min: 4_000_000_000,
      price_max: 6_000_000_000,
      city: "tehran",
      page: 1,
    });

    const urls = calls().map((call) => call.url);
    expect(urls.some((url) => url.includes("/cad/api/filter/vehicle"))).toBe(true);
    expect(urls.some((url) => url.includes("/gen/api/filters/region"))).toBe(true);

    const search = callUrl(urls.findIndex((url) => url.includes("/cad/api/search")));
    expect(search.searchParams.get("brand")).toBe("jac");
    expect(search.searchParams.get("model")).toBe("jac,s5");
    expect(search.searchParams.get("yearFrom")).toBe("1400");
    expect(search.searchParams.get("yearTo")).toBe("1402");
    expect(search.searchParams.get("priceFrom")).toBe("4000000000");
    expect(search.searchParams.get("priceTo")).toBe("6000000000");
    expect(search.searchParams.get("city")).toBe("tehran,tehran");
    expect(search.searchParams.get("pageIndex")).toBe("0");

    expect(result.source).toContain("bama.ir");
    expect(Number.isNaN(Date.parse(result.retrieved_at))).toBe(false);
    expect(result.page).toBe(1);
    expect(result.count).toBe(2);
    expect(result.has_next).toBe(false);

    const first = result.listings[0];
    expect(first?.id).toBe("TESTA0001");
    expect(first?.title).toBe("جک، S5");
    expect(first?.brand).toBe("جک");
    expect(first?.model).toBe("S5");
    expect(first?.year).toBe("1401");
    expect(first?.year_number).toBe(1401);
    expect(first?.price_toman).toBe(5_200_000_000);
    expect(first?.mileage_km).toBe(80_000);
    expect(first?.city).toBe("فریدون کنار");
    expect(first?.url).toBe("https://bama.ir/car/detail-TESTA0001-jac-s5-at1500-1401");
    expect(first?.transmission).toBe("اتوماتیک");
    expect(first?.fuel).toBe("بنزینی");
  });

  it("resolves Persian brand and model names through the public catalog", async () => {
    standardRoutes();

    const result = await searchCars({ brand: "جک", model: "S5" });
    const searchCall = calls().find((call) => call.url.includes("/cad/api/search"));
    const search = new URL(searchCall?.url ?? "");

    expect(search.searchParams.get("brand")).toBe("jac");
    expect(search.searchParams.get("model")).toBe("jac,s5");
    expect(result.request.brand).toBe("jac");
    expect(result.request.model).toBe("jac,s5");
  });

  it("canonicalises common model names to Bama slugs", async () => {
    standardRoutes();

    await searchCars({ brand: "پژو", model: "206" });
    const searchCall = calls().find((call) => call.url.includes("/cad/api/search"));
    const search = new URL(searchCall?.url ?? "");

    expect(search.searchParams.get("brand")).toBe("peugeot");
    expect(search.searchParams.get("model")).toBe("peugeot,206ir");
  });

  it("maps a city name to a Bama city value", async () => {
    standardRoutes();

    await searchCars({ city: "کرج" });
    const searchCall = calls().find((call) => call.url.includes("/cad/api/search"));
    const search = new URL(searchCall?.url ?? "");

    expect(search.searchParams.get("city")).toBe("alborz,karaj");
    expect(search.searchParams.get("province")).toBeNull();
  });

  it("maps a province name to the province filter", async () => {
    standardRoutes();

    await searchCars({ city: "alborz" });
    const searchCall = calls().find((call) => call.url.includes("/cad/api/search"));
    const search = new URL(searchCall?.url ?? "");

    expect(search.searchParams.get("province")).toBe("alborz");
    expect(search.searchParams.get("city")).toBeNull();
  });

  it("returns an empty result with a note when nothing matches", async () => {
    const empty = clone(fixture("search.json")) as { data: { ads: unknown[] } };
    empty.data.ads = [];
    standardRoutes(empty);

    const result = await searchCars({ city: "tehran" });

    expect(result.count).toBe(0);
    expect(result.listings).toEqual([]);
    expect(result.note).toMatch(/no listings matched/i);
  });

  it("rejects an inverted price range without a network call", async () => {
    await expect(searchCars({ price_min: 20, price_max: 10 })).rejects.toBeInstanceOf(BamaError);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("rejects an inverted year range without a network call", async () => {
    await expect(searchCars({ year_from: 1402, year_to: 1400 })).rejects.toBeInstanceOf(BamaError);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("rejects an unknown brand with an actionable message", async () => {
    standardRoutes();

    await expect(searchCars({ brand: "atlantis" })).rejects.toThrow(/bama_list_brands/i);
    expect(calls().some((call) => call.url.includes("/cad/api/search"))).toBe(false);
  });

  it("retries a 429 once and then succeeds", async () => {
    vi.useFakeTimers();
    fetchMock
      .mockResolvedValueOnce(new Response(null, { status: 429 }))
      .mockResolvedValueOnce(jsonResponse(fixture("search.json")));

    const promise = searchCars({ page: 1 });
    await vi.runAllTimersAsync();
    const result = await promise;

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(result.count).toBe(2);
  });

  it("gives up after two retries of a 429", async () => {
    vi.useFakeTimers();
    fetchMock
      .mockResolvedValueOnce(new Response(null, { status: 429 }))
      .mockResolvedValueOnce(new Response(null, { status: 429 }))
      .mockResolvedValueOnce(new Response(null, { status: 429 }));

    const promise = searchCars({ page: 1 }).catch((error: unknown) => error);
    await vi.runAllTimersAsync();
    const error = await promise;

    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(error).toBeInstanceOf(BamaError);
    expect((error as Error).message).toMatch(/rate-limiting/i);
  });

  it("retries a 5xx once and then succeeds", async () => {
    vi.useFakeTimers();
    fetchMock
      .mockResolvedValueOnce(new Response(null, { status: 502 }))
      .mockResolvedValueOnce(jsonResponse(fixture("search.json")));

    const promise = searchCars({ page: 1 });
    await vi.runAllTimersAsync();
    const result = await promise;

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(result.count).toBe(2);
  });

  it("rejects malformed JSON with a clear message", async () => {
    fetchMock.mockResolvedValueOnce(textResponse("{not json"));

    await expect(searchCars({ page: 1 })).rejects.toThrow(/malformed response/i);
  });

  it("caches an identical search for 60 seconds", async () => {
    fetchMock.mockImplementation(() => Promise.resolve(jsonResponse(fixture("search.json"))));

    await searchCars({ page: 1 });
    await searchCars({ page: 1 });
    expect(fetchMock).toHaveBeenCalledTimes(1);

    vi.useFakeTimers();
    vi.advanceTimersByTime(60_001);
    await searchCars({ page: 1 });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("sends the documented user agent and timeout", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(fixture("search.json")));

    await searchCars({ page: 1 });
    const init = calls()[0]?.init;
    const headers = new Headers(init?.headers);

    expect(headers.get("user-agent")).toBe("diyar-mcp/bama (+https://github.com/Kia-Karami/Diyar)");
    expect(headers.get("accept")).toBe("application/json");
    expect(init?.signal).toBeInstanceOf(AbortSignal);
  });
});

describe("getCar", () => {
  it("maps a listing and removes contact details", async () => {
    const detail = clone(fixture("detail.json")) as {
      data: { detail: Record<string, unknown> };
    };
    detail.data.detail.description =
      "خودرو سالم\nتماس: ۰۹۱۲۳۴۵۶۷۸۹\ntest@example.com\nآدرس: تهران، خیابان نمونه، پلاک ۱۲";
    standardRoutes();
    routeFetch([["/cad/api/detail/", () => jsonResponse(detail)]]);

    const car = await getCar(
      "https://bama.ir/car/detail-TESTA0001-jac-s5-at1500-1401?source=share",
    );
    const serialized = JSON.stringify(car);

    expect(calls()[0]?.url).toBe("https://bama.ir/cad/api/detail/TESTA0001");
    expect(car.id).toBe("TESTA0001");
    expect(car.url).toBe("https://bama.ir/car/detail-TESTA0001-jac-s5-at1500-1401");
    expect(car.title).toBe("جک، S5");
    expect(car.brand).toBe("جک");
    expect(car.brand_slug).toBe("jac");
    expect(car.model).toBe("S5");
    expect(car.model_slug).toBe("s5");
    expect(car.trim).toBe("1.5 لیتر اتوماتیک");
    expect(car.year).toBe("1401");
    expect(car.price.amount_toman).toBe(5_200_000_000);
    expect(car.mileage_km).toBe(80_000);
    expect(car.color).toBe("سفید / -");
    expect(car.city).toBe("فریدون کنار");
    expect(car.province).toBe("مازندران");
    expect(car.specs.volume).toBe("1.5 لیتر");
    expect(car.specs.engine).toContain("توربوشارژ");
    expect(car.image_count).toBe(4);
    expect(car.breadcrumb.at(-1)?.title).toBe("جزییات");

    expect(car.description).toContain("خودرو سالم");
    expect(car.description).toContain("[address removed]");
    for (const secret of ["۰۹۱۲۳۴۵۶۷۸۹", "test@example.com", "خیابان نمونه"]) {
      expect(serialized).not.toContain(secret);
    }
  });

  it("accepts a bare id and a short bama.ir URL", async () => {
    expect(extractListingId("x6eo1s5m")).toBe("x6eo1s5m");
    expect(extractListingId("https://bama.ir/car/detail-x6eo1s5m-jac-s5-at1500-1401")).toBe(
      "x6eo1s5m",
    );
    expect(extractListingId("bama.ir/car/detail-x6eo1s5m")).toBe("x6eo1s5m");
  });

  it("rejects other hosts and URLs without a listing id", async () => {
    await expect(getCar("https://example.com/car/detail-x6eo1s5m")).rejects.toThrow(
      /only bama\.ir/i,
    );
    await expect(getCar("https://bama.ir/car")).rejects.toThrow(/does not contain a listing id/i);
    await expect(getCar("not a valid id!")).rejects.toThrow(/not a valid Bama listing id/i);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("explains an unknown or removed listing on 404", async () => {
    fetchMock.mockResolvedValueOnce(
      jsonResponse({ status: false, errors: ["یافت نشد."], data: null }, 404),
    );

    const error = await getCar("UNKNOWN0").catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(BamaError);
    expect((error as Error).message).toMatch(/listing not found/i);
    expect((error as Error).message).toMatch(/check the id/i);
  });

  it("rejects a malformed detail response", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse({ status: true, data: {} }));

    await expect(getCar("x6eo1s5m")).rejects.toThrow(/without detail fields/i);
  });
});

describe("getPrice", () => {
  it("combines the price catalogue with live listing asking prices", async () => {
    const price = clone(fixture("price.json")) as {
      data: { brand: string; model: string };
    };
    price.data.brand = "jac";
    price.data.model = "s5";
    routeFetch([
      ["/cad/api/filter/vehicle", () => jsonResponse(fixture("filter.json"))],
      ["/cad/api/price/detail", () => jsonResponse(price)],
      ["/cad/api/search", () => jsonResponse(fixture("search.json"))],
    ]);

    const result = await getPrice({ brand: "jac", model: "s5", year: 1401 });

    expect(result.currency).toBe("Toman");
    expect(result.price_source).toBe("price_catalog_and_listings");
    expect(result.catalog.available).toBe(true);
    expect(result.catalog.matched_year).toBeNull();
    expect(result.catalog.stats).toEqual({
      count: 2,
      min_toman: 19_300_000_000,
      max_toman: 19_500_000_000,
      median_toman: 19_400_000_000,
      average_toman: 19_400_000_000,
    });
    expect(result.listings.stats?.count).toBe(2);
    expect(result.listings.stats?.median_toman).toBe(5_200_000_000);
    expect(result.listings.recent).toHaveLength(2);
    expect(result.note).toMatch(/zero-kilometre/i);
    expect(result.note).toMatch(/did not contain a matching model year/i);

    const priceCall = calls().find((call) => call.url.includes("/cad/api/price/detail"));
    const priceUrl = new URL(priceCall?.url ?? "");
    expect(priceUrl.searchParams.get("brand")).toBe("jac");
    expect(priceUrl.searchParams.get("model")).toBe("s5");
  });

  it("matches a catalogue model year when one is present", async () => {
    const price = clone(fixture("price.json")) as {
      data: { brand: string; model: string; items: Array<{ detail: { model_year: number } }> };
    };
    price.data.brand = "jac";
    price.data.model = "s5";
    for (const item of price.data.items) {
      item.detail.model_year = 1401;
    }
    routeFetch([
      ["/cad/api/filter/vehicle", () => jsonResponse(fixture("filter.json"))],
      ["/cad/api/price/detail", () => jsonResponse(price)],
      ["/cad/api/search", () => jsonResponse(fixture("search.json"))],
    ]);

    const result = await getPrice({ brand: "jac", model: "s5", year: 1401 });

    expect(result.catalog.matched_year).toBe(1401);
    expect(result.catalog.stats?.count).toBe(2);
  });

  it("falls back to listings and says so when the catalogue has no entry", async () => {
    const price = clone(fixture("price.json")) as { data: { items: unknown } };
    price.data.items = null;
    routeFetch([
      ["/cad/api/filter/vehicle", () => jsonResponse(fixture("filter.json"))],
      ["/cad/api/price/detail", () => jsonResponse(price)],
      ["/cad/api/search", () => jsonResponse(fixture("search.json"))],
    ]);

    const result = await getPrice({ brand: "jac", model: "s5" });

    expect(result.catalog.available).toBe(false);
    expect(result.price_source).toBe("listings_only");
    expect(result.listings.stats?.median_toman).toBe(5_200_000_000);
    expect(result.note).toMatch(/no entry/i);
  });

  it("retries the search without a year when the year filter matches nothing", async () => {
    const empty = clone(fixture("search.json")) as { data: { ads: unknown[] } };
    empty.data.ads = [];
    let searches = 0;
    routeFetch([
      ["/cad/api/filter/vehicle", () => jsonResponse(fixture("filter.json"))],
      ["/cad/api/price/detail", () => jsonResponse(fixture("price.json"))],
      [
        "/cad/api/search",
        () => {
          searches += 1;
          return jsonResponse(searches === 1 ? empty : fixture("search.json"));
        },
      ],
    ]);

    const result = await getPrice({ brand: "jac", model: "s5", year: 1399 });

    expect(searches).toBe(2);
    expect(result.listings.count).toBe(2);
    expect(result.note).toMatch(/without a year filter/i);
  });

  it("says the catalogue request failed instead of claiming there is no entry", async () => {
    routeFetch([
      ["/cad/api/filter/vehicle", () => jsonResponse(fixture("filter.json"))],
      [
        "/cad/api/price/detail",
        () => jsonResponse({ status: false, errors: ["temporary failure"], data: null }, 404),
      ],
      ["/cad/api/search", () => jsonResponse(fixture("search.json"))],
    ]);

    const result = await getPrice({ brand: "jac", model: "s5" });

    expect(result.price_source).toBe("listings_only");
    expect(result.catalog.note).toMatch(/request failed/i);
    expect(result.note).toMatch(/could not be loaded/i);
  });

  it("requires a brand and model", async () => {
    routeFetch([["/cad/api/filter/vehicle", () => jsonResponse(fixture("filter.json"))]]);

    await expect(getPrice({ brand: "jac", model: "unknown-model" })).rejects.toThrow(
      /unknown model/i,
    );
  });
});

describe("listBrands", () => {
  it("lists brands with model counts", async () => {
    routeFetch([["/cad/api/filter/vehicle", () => jsonResponse(fixture("filter.json"))]]);

    const result = await listBrands();

    expect(result.count).toBe(2);
    expect(result.brands).toContainEqual({
      slug: "jac",
      name_fa: "جک",
      model_count: 2,
    });
    expect(result.note).toMatch(/pass a brand/i);
  });

  it("lists models for one brand with their Bama values", async () => {
    routeFetch([["/cad/api/filter/vehicle", () => jsonResponse(fixture("filter.json"))]]);

    const result = await listBrands("پژو");

    expect(result.count).toBe(2);
    expect(result.brands[0]?.slug).toBe("peugeot");
    expect(result.brands[0]?.models).toContainEqual({
      slug: "206ir",
      name_fa: "پژو 206",
      value: "peugeot,206ir",
    });
  });

  it("explains an unknown brand", async () => {
    routeFetch([["/cad/api/filter/vehicle", () => jsonResponse(fixture("filter.json"))]]);

    await expect(listBrands("atlantis")).rejects.toThrow(/bama_list_brands/i);
  });
});

describe("resolveLocation", () => {
  it("passes through explicit Bama values", async () => {
    await expect(resolveLocation("tehran,tehran")).resolves.toEqual({ city: "tehran,tehran" });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("falls back to a province slug when the region endpoint is unavailable", async () => {
    fetchMock.mockRejectedValueOnce(new Error("network down"));

    await expect(resolveLocation("tehran")).resolves.toEqual({ province: "tehran" });
  });
});

describe("tool handlers", () => {
  it("wraps success as pretty JSON and errors as actionable text", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(fixture("search.json")));

    const success = await handleSearchCars({ page: 1 });
    expect(success.isError).toBeUndefined();
    const parsed = JSON.parse(success.content[0]?.text ?? "{}") as {
      source?: string;
      count?: number;
    };
    expect(parsed.source).toContain("bama.ir");
    expect(parsed.count).toBe(2);

    const failure = await handleGetCar("https://example.com/nope");
    expect(failure.isError).toBe(true);
    expect(failure.content[0]?.text).toMatch(/^Error: /);
    expect(failure.content[0]?.text).toMatch(/only bama\.ir/i);
  });

  it("exposes price and brand handlers", async () => {
    routeFetch([
      ["/cad/api/filter/vehicle", () => jsonResponse(fixture("filter.json"))],
      ["/cad/api/price/detail", () => jsonResponse(fixture("price.json"))],
      ["/cad/api/search", () => jsonResponse(fixture("search.json"))],
    ]);

    const price = await handleGetPrice({ brand: "jac", model: "s5" });
    expect(JSON.parse(price.content[0]?.text ?? "{}")).toHaveProperty("catalog");

    clearCache();
    const brands = await handleListBrands();
    expect(JSON.parse(brands.content[0]?.text ?? "{}")).toHaveProperty("brands");
  });
});
