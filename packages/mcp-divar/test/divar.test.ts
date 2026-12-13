import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  DivarError,
  clearCache,
  extractToken,
  getListing,
  listCategories,
  listCities,
  parseToman,
  sanitizeText,
  searchListings,
} from "../src/client.js";
import {
  handleGetListing,
  handleListCategories,
  handleListCities,
  handleSearchListings,
} from "../src/tools.js";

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

function requestBody(callIndex: number): Record<string, unknown> {
  const call = fetchMock.mock.calls[callIndex] as [string, RequestInit] | undefined;
  const body = call?.[1].body;
  if (typeof body !== "string") {
    throw new Error("Request body was not a string");
  }
  return JSON.parse(body) as Record<string, unknown>;
}

describe("price parsing and text safety", () => {
  it("parses Persian prices with separators and RTL marks", () => {
    expect(parseToman("‏۱۰,۹۰۰,۰۰۰,۰۰۰ تومان")).toBe(10_900_000_000);
    expect(parseToman("اجاره: ۱۵,۰۰۰,۰۰۰ تومان")).toBe(15_000_000);
    expect(parseToman("رهن کامل")).toBeUndefined();
    expect(parseToman(undefined)).toBeUndefined();
  });

  it("removes phone numbers, e-mail, links and address lines", () => {
    const cleaned = sanitizeText(
      "توضیحات\nآدرس: تهران، خیابان نمونه، پلاک ۱۲\nتماس: ۰۹۱۲۳۴۵۶۷۸۹\ntest@example.com\nhttps://t.me/sample",
    );
    expect(cleaned).not.toContain("۰۹۱۲۳۴۵۶۷۸۹");
    expect(cleaned).not.toContain("test@example.com");
    expect(cleaned).not.toContain("t.me/sample");
    expect(cleaned).not.toContain("خیابان نمونه");
    expect(cleaned).toContain("[address removed]");
    expect(cleaned).toContain("[contact removed]");
  });
});

describe("searchListings", () => {
  it("searches a city and maps listings, prices and URLs", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(fixture("search-apartment-rent.json")));

    const result = await searchListings({
      query: "آپارتمان",
      city: "tehran",
      category: "apartment-rent",
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("https://api.divar.ir/v8/postlist/w/search");
    expect(init.method).toBe("POST");

    const body = requestBody(0) as {
      city_ids: string[];
      search_data: { form_data: { data: Record<string, unknown> }; query: string };
    };
    expect(body.city_ids).toEqual(["1"]);
    expect(body.search_data.query).toBe("آپارتمان");
    expect(body.search_data.form_data.data.category).toEqual({
      str: { value: "apartment-rent" },
    });

    expect(result.source).toContain("api.divar.ir");
    expect(Number.isNaN(Date.parse(result.retrieved_at))).toBe(false);
    expect(result.count).toBe(3);
    expect(result.has_more).toBe(true);

    const first = result.listings[0];
    expect(first?.token).toBe("TESTA0001");
    expect(first?.title).toBe("آپارتمان ۸۰ متری دو خواب در ونک");
    expect(first?.price_toman).toBe(15_000_000);
    expect(first?.deposit_toman).toBe(1_000_000_000);
    expect(first?.city).toBe("تهران");
    expect(first?.neighborhood).toBe("ونک");
    expect(first?.url).toBe("https://divar.ir/v/TESTA0001");
    expect(first?.posted_at).toBe("2026-12-13T10:00:00.000000Z");

    // "رهن کامل" has no numeric rent.
    expect(result.listings[1]?.price_toman).toBeNull();
    expect(result.listings[1]?.deposit_toman).toBe(5_000_000_000);
  });

  it("resolves Persian city names and ids", async () => {
    fetchMock
      .mockResolvedValueOnce(jsonResponse(fixture("search-apartment-rent.json")))
      .mockResolvedValueOnce(jsonResponse(fixture("search-apartment-rent.json")));

    await searchListings({ query: "خانه", city: "تهران" });
    await searchListings({ query: "اجاره", city: "1" });

    expect((requestBody(0) as { city_ids: string[] }).city_ids).toEqual(["1"]);
    expect((requestBody(1) as { city_ids: string[] }).city_ids).toEqual(["1"]);
  });

  it("maps known divar.ir URL aliases to API category values", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(fixture("search-apartment-rent.json")));

    await searchListings({
      query: "آپارتمان",
      city: "tehran",
      category: "buy-apartment",
    });

    const data = (
      requestBody(0) as {
        search_data: { form_data: { data: { category?: { str: { value: string } } } } };
      }
    ).search_data.form_data.data;
    expect(data.category).toEqual({ str: { value: "apartment-sell" } });
  });

  it("uses the price filter for sale categories and rent for rental categories", async () => {
    fetchMock
      .mockResolvedValueOnce(jsonResponse(fixture("search-apartment-rent.json")))
      .mockResolvedValueOnce(jsonResponse(fixture("search-apartment-rent.json")));

    const sale = await searchListings({
      query: "آپارتمان",
      city: "tehran",
      category: "apartment-sell",
      min_price: 10_000_000_000,
      max_price: 12_000_000_000,
    });
    const saleData = (
      requestBody(0) as {
        search_data: { form_data: { data: { price?: { number_range: unknown } } } };
      }
    ).search_data.form_data.data;
    expect(saleData.price).toEqual({
      number_range: { minimum: 10_000_000_000, maximum: 12_000_000_000 },
    });
    expect(sale.request.price_field).toBe("price");

    const rent = await searchListings({
      query: "آپارتمان",
      city: "tehran",
      category: "apartment-rent",
      min_price: 50_000_000,
      max_price: 60_000_000,
    });
    const rentData = (
      requestBody(1) as {
        search_data: { form_data: { data: { rent?: { number_range: unknown } } } };
      }
    ).search_data.form_data.data;
    expect(rentData.rent).toEqual({
      number_range: { minimum: 50_000_000, maximum: 60_000_000 },
    });
    expect(rent.request.price_field).toBe("rent");
  });

  it("rejects an inverted price range without a network call", async () => {
    await expect(
      searchListings({
        query: "آپارتمان",
        city: "tehran",
        min_price: 20_000_000,
        max_price: 10_000_000,
      }),
    ).rejects.toBeInstanceOf(DivarError);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("walks the cursor for page 2 and reports the page", async () => {
    fetchMock
      .mockResolvedValueOnce(jsonResponse(fixture("search-apartment-rent.json")))
      .mockResolvedValueOnce(jsonResponse(fixture("search-page2.json")));

    const result = await searchListings({
      query: "آپارتمان",
      city: "tehran",
      category: "apartment-rent",
      page: 2,
    });

    expect(fetchMock).toHaveBeenCalledTimes(2);
    const second = requestBody(1) as { pagination_data?: Record<string, unknown> };
    expect(second.pagination_data).toEqual(
      (
        fixture("search-apartment-rent.json") as {
          pagination: { data: Record<string, unknown> };
        }
      ).pagination.data,
    );
    expect(result.page).toBe(2);
    expect(result.count).toBe(1);
    expect(result.has_more).toBe(false);
    expect(result.listings[0]?.token).toBe("TESTB0001");
  });

  it("explains when the requested page is past the last page", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(fixture("search-page2.json")));

    await expect(searchListings({ query: "آپارتمان", city: "tehran", page: 2 })).rejects.toThrow(
      /past the last available page/i,
    );
  });

  it("rejects an unknown city with an actionable message", async () => {
    await expect(searchListings({ query: "خانه", city: "atlantis" })).rejects.toThrow(
      /call divar_list_cities/i,
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("retries a 429 once and then succeeds", async () => {
    vi.useFakeTimers();
    fetchMock
      .mockResolvedValueOnce(new Response(null, { status: 429 }))
      .mockResolvedValueOnce(jsonResponse(fixture("search-apartment-rent.json")));

    const promise = searchListings({ query: "آپارتمان", city: "tehran" });
    await vi.runAllTimersAsync();
    const result = await promise;

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(result.count).toBe(3);
  });

  it("gives up after two retries of a 429", async () => {
    vi.useFakeTimers();
    fetchMock
      .mockResolvedValueOnce(new Response(null, { status: 429 }))
      .mockResolvedValueOnce(new Response(null, { status: 429 }))
      .mockResolvedValueOnce(new Response(null, { status: 429 }));

    const promise = searchListings({ query: "آپارتمان", city: "tehran" }).catch(
      (error: unknown) => error,
    );
    await vi.runAllTimersAsync();
    const error = await promise;

    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(error).toBeInstanceOf(DivarError);
    expect((error as Error).message).toMatch(/rate-limiting/i);
  });

  it("gives up after retrying a 5xx", async () => {
    vi.useFakeTimers();
    fetchMock
      .mockResolvedValueOnce(new Response(null, { status: 502 }))
      .mockResolvedValueOnce(new Response(null, { status: 503 }))
      .mockResolvedValueOnce(new Response(null, { status: 500 }));

    const promise = searchListings({ query: "آپارتمان", city: "tehran" }).catch(
      (error: unknown) => error,
    );
    await vi.runAllTimersAsync();
    const error = await promise;

    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect((error as Error).message).toMatch(/server error/i);
  });

  it("rejects malformed JSON with a clear message", async () => {
    fetchMock.mockResolvedValueOnce(textResponse("{not json"));

    await expect(searchListings({ query: "آپارتمان", city: "tehran" })).rejects.toThrow(
      /malformed response/i,
    );
  });

  it("caches an identical search for 60 seconds", async () => {
    fetchMock.mockImplementation(() =>
      Promise.resolve(jsonResponse(fixture("search-apartment-rent.json"))),
    );

    await searchListings({ query: "آپارتمان", city: "tehran", category: "apartment-rent" });
    await searchListings({ query: "آپارتمان", city: "tehran", category: "apartment-rent" });
    expect(fetchMock).toHaveBeenCalledTimes(1);

    vi.useFakeTimers();
    vi.advanceTimersByTime(60_001);
    await searchListings({ query: "آپارتمان", city: "tehran", category: "apartment-rent" });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});

describe("getListing", () => {
  it("maps a sale listing and strips contact details and coordinates", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(fixture("listing-apartment-sell.json")));

    const listing = await getListing("https://divar.ir/v/sample-title/TESTA0001?source=share");
    const serialized = JSON.stringify(listing);

    expect(fetchMock.mock.calls[0]?.[0]).toBe("https://api.divar.ir/v8/posts-v2/web/TESTA0001");
    expect(listing.token).toBe("TESTA0001");
    expect(listing.url).toBe("https://divar.ir/v/TESTA0001");
    expect(listing.title).toContain("فروش آپارتمان");
    expect(listing.price).toEqual({
      raw: "‏۱۰,۹۰۰,۰۰۰,۰۰۰ تومان",
      amount_toman: 10_900_000_000,
    });
    expect(listing.deposit).toBeNull();
    expect(listing.rent).toBeNull();
    expect(listing.location).toEqual({
      city: "تهران",
      city_slug: "tehran",
      neighborhood: "سلسبیل جنوبی",
    });
    expect(listing.category.slug).toBe("apartment-sell");
    expect(listing.category.name).toBe("فروش آپارتمان");
    expect(listing.category.breadcrumb).toEqual(["املاک", "فروش مسکونی", "فروش آپارتمان"]);
    expect(listing.attributes).toContainEqual({ name: "طبقه", value: "۲ از ۴" });
    expect(listing.features).toContain("آسانسور");
    expect(listing.image_count).toBe(3);
    expect(listing.posted_time).toBe("دیروز");

    expect(listing.description).toContain("آپارتمان ۶۲ متری");
    expect(listing.description).toContain("[address removed]");
    expect(listing.description).toContain("[contact removed]");
    for (const secret of [
      "۰۹۱۲۳۴۵۶۷۸۹",
      "test@example.com",
      "sample_agent",
      "خیابان نمونه",
      "35.65755192564",
      "51.362494624766",
      "sanitized-contact-uuid",
    ]) {
      expect(serialized).not.toContain(secret);
    }
  });

  it("returns deposit and rent for a rental listing", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(fixture("listing-apartment-rent.json")));

    const listing = await getListing("TESTB0001");

    expect(listing.price).toBeNull();
    expect(listing.deposit).toEqual({ raw: "1000000000", amount_toman: 1_000_000_000 });
    expect(listing.rent).toEqual({ raw: "15000000", amount_toman: 15_000_000 });
    expect(listing.image_count).toBe(2);
    expect(listing.posted_time).toBe("۳ هفته پیش");
  });

  it("accepts a short divar.ir URL and rejects other hosts", async () => {
    expect(extractToken("https://divar.ir/v/TESTA0001")).toBe("TESTA0001");
    expect(extractToken("divar.ir/v/some-title/TESTA0001")).toBe("TESTA0001");
    expect(extractToken("TESTA0001")).toBe("TESTA0001");

    await expect(getListing("https://example.com/v/TESTA0001")).rejects.toThrow(/only divar\.ir/i);
    await expect(getListing("https://divar.ir/s/tehran")).rejects.toThrow(
      /does not contain a listing token/i,
    );
    await expect(getListing("not a token!")).rejects.toThrow(/not a valid/i);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("explains an unknown token or removed listing on 404", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse({ code: 5, message: "آگهی یافت نشد" }, 404));

    const error = await getListing("UNKNOWN0").catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(DivarError);
    expect((error as Error).message).toMatch(/listing not found/i);
    expect((error as Error).message).toMatch(/check the token/i);
  });
});

describe("static lists and tool handlers", () => {
  it("returns categories with values and aliases", () => {
    const result = listCategories();
    expect(result.categories.length).toBeGreaterThan(5);
    expect(result.categories).toContainEqual(
      expect.objectContaining({ value: "real-estate", name: "املاک" }),
    );
    expect(result.categories.find((item) => item.value === "personal")?.aliases).toEqual([
      "personal-goods",
    ]);
    expect(result.source).toContain("verified");
  });

  it("returns verified cities with ids and slugs", () => {
    const result = listCities();
    expect(result.cities).toContainEqual({ id: "1", name: "تهران", slug: "tehran" });
    expect(result.cities).toContainEqual({ id: "2", name: "کرج", slug: "karaj" });
    expect(result.cities.length).toBe(22);
  });

  it("wraps success as pretty JSON and errors as actionable text", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(fixture("search-apartment-rent.json")));

    const success = await handleSearchListings({
      query: "آپارتمان",
      city: "tehran",
      category: "apartment-rent",
    });
    expect(success.isError).toBeUndefined();
    const parsed = JSON.parse(success.content[0]?.text ?? "{}") as {
      source?: string;
      count?: number;
    };
    expect(parsed.source).toContain("api.divar.ir");
    expect(parsed.count).toBe(3);

    const failure = await handleGetListing("https://example.com/nope");
    expect(failure.isError).toBe(true);
    expect(failure.content[0]?.text).toMatch(/^Error: /);
    expect(failure.content[0]?.text).toMatch(/only divar\.ir/i);
  });

  it("exposes static tool handlers", () => {
    expect(JSON.parse(handleListCategories().content[0]?.text ?? "{}")).toHaveProperty(
      "categories",
    );
    expect(JSON.parse(handleListCities().content[0]?.text ?? "{}")).toHaveProperty("cities");
  });
});
