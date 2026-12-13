import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  SheypoorError,
  clearCache,
  extractToken,
  getListing,
  listCategories,
  listCities,
  parseToman,
  sanitizeText,
  searchListings,
  stripHtml,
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

function requestUrl(callIndex: number): URL {
  const call = fetchMock.mock.calls[callIndex] as [string, RequestInit] | undefined;
  const url = call?.[0];
  if (typeof url !== "string") {
    throw new Error("Request URL was not a string");
  }
  return new URL(url);
}

describe("price parsing and text safety", () => {
  it("parses Persian, Latin and negotiable amounts", () => {
    expect(parseToman("۱۲,۵۰۰,۰۰۰,۰۰۰ تومان")).toBe(12_500_000_000);
    expect(parseToman("22,000,000")).toBe(22_000_000);
    expect(parseToman(500_000_000)).toBe(500_000_000);
    expect(parseToman("توافقی")).toBeNull();
    expect(parseToman(undefined)).toBeNull();
  });

  it("removes phone numbers, e-mail, links and address lines", () => {
    const cleaned = sanitizeText(
      "توضیحات\nآدرس: تهران، خیابان نمونه، پلاک ۱۲\nتماس: ۰۹۱۲۳۴۵۶۷۸۹\nmasked 0939XXX0218 (نمایش کامل)\ntest@example.com\nhttps://t.me/sample",
    );
    expect(cleaned).not.toContain("۰۹۱۲۳۴۵۶۷۸۹");
    expect(cleaned).not.toContain("0939XXX0218");
    expect(cleaned).not.toContain("test@example.com");
    expect(cleaned).not.toContain("t.me/sample");
    expect(cleaned).not.toContain("خیابان نمونه");
    expect(cleaned).not.toContain("نمایش کامل");
    expect(cleaned).toContain("[address removed]");
    expect(cleaned).toContain("[contact removed]");
  });

  it("strips HTML before scrubbing", () => {
    const stripped = stripHtml("<p>سلام<br>تماس 09123456789</p>");
    expect(stripped).not.toContain("<");
    expect(stripped).toContain("سلام");
    expect(sanitizeText(stripped)).not.toContain("09123456789");
  });
});

describe("searchListings", () => {
  it("searches a city and maps listings, prices and URLs", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(fixture("search-sale.json")));

    const result = await searchListings({ query: "آپارتمان", city: "tehran" });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const url = requestUrl(0);
    expect(url.origin + url.pathname).toBe("https://www.sheypoor.com/api/v10.0.0/search/tehran");
    expect(url.searchParams.get("q")).toBe("آپارتمان");
    expect(url.searchParams.has("page")).toBe(false);

    expect(result.source).toContain("sheypoor.com");
    expect(Number.isNaN(Date.parse(result.retrieved_at))).toBe(false);
    expect(result.count).toBe(3);
    expect(result.total).toBe(2400);
    expect(result.has_more).toBe(true);
    expect(result.request).toEqual({
      query: "آپارتمان",
      city: "تهران",
      city_slug: "tehran",
      category: null,
      min_price_toman: null,
      max_price_toman: null,
    });

    const first = result.listings[0];
    expect(first?.token).toBe("400000001");
    expect(first?.title).toBe("آپارتمان نمونه ۸۰ متری در ونک");
    expect(first?.url).toBe("https://www.sheypoor.com/v/sample-apartment-400000001.html");
    expect(first?.price?.amount_toman).toBe(12_500_000_000);
    expect(first?.price?.amount_text).toBe("12,500,000,000");
    expect(first?.price?.label).toBeNull();
    expect(first?.city).toBe("تهران");
    expect(first?.neighborhood).toBe("ونک");
    expect(first?.posted_time).toBe("۲ ساعت پیش");
    expect(first?.image_count).toBe(3);
    expect(first?.category_id).toBe(43604);

    const second = result.listings[1];
    expect(second?.price?.amount_toman).toBeNull();
    expect(second?.price?.amount_text).toBe("توافقی");
    expect(second?.neighborhood).toBeNull();

    // Listing nested inside the "special" group is included; banner/nativeAd are not.
    expect(result.listings[2]?.token).toBe("400000003");
    expect(result.listings[2]?.image_count).toBe(5);
    expect(result.listings).toHaveLength(3);
  });

  it("resolves Persian city names and passes query, price and page filters", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(fixture("search-sale.json")));

    const result = await searchListings({
      query: "پژو",
      city: "تهران",
      category: "وسایل نقلیه",
      min_price: 100_000_000,
      max_price: 900_000_000,
      page: 2,
    });

    const url = requestUrl(0);
    expect(url.pathname).toBe("/api/v10.0.0/search/tehran/vehicles");
    expect(url.searchParams.get("q")).toBe("پژو");
    expect(url.searchParams.get("page")).toBe("2");
    expect(url.searchParams.get("mnp")).toBe("100000000");
    expect(url.searchParams.get("mxp")).toBe("900000000");
    expect(result.page).toBe(2);
    expect(result.request.category).toBe("vehicles");
  });

  it("passes subcategory slugs through unchanged", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(fixture("search-sale.json")));

    await searchListings({
      query: "آپارتمان",
      city: "tehran",
      category: "houses-apartments-for-sale",
    });

    expect(requestUrl(0).pathname).toBe("/api/v10.0.0/search/tehran/houses-apartments-for-sale");
  });

  it("maps rent deposit and monthly rent entries", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(fixture("search-rent.json")));

    const result = await searchListings({ query: "اجاره", city: "tehran" });

    expect(result.count).toBe(3);
    const first = result.listings[0];
    expect(first?.prices).toHaveLength(2);
    expect(first?.prices[0]).toEqual({
      label: "رهن",
      amount_text: "500,000,000",
      amount_toman: 500_000_000,
      currency: "تومان",
    });
    expect(first?.prices[1]).toEqual({
      label: "اجاره",
      amount_text: "22,000,000",
      amount_toman: 22_000_000,
      currency: "تومان",
    });
    expect(first?.price?.label).toBe("رهن");

    const negotiable = result.listings[2];
    expect(negotiable?.prices[0]?.amount_toman).toBeNull();
    expect(negotiable?.prices[1]?.amount_toman).toBeNull();
  });

  it("rejects an inverted price range without a network call", async () => {
    await expect(
      searchListings({
        query: "آپارتمان",
        city: "tehran",
        min_price: 20_000_000,
        max_price: 10_000_000,
      }),
    ).rejects.toBeInstanceOf(SheypoorError);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("rejects an unknown city with an actionable message", async () => {
    await expect(searchListings({ query: "خانه", city: "atlantis" })).rejects.toThrow(
      /call sheypoor_list_cities/i,
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("rejects an unknown category with an actionable message", async () => {
    await expect(
      searchListings({ query: "خانه", city: "tehran", category: "دسته-نامعلوم" }),
    ).rejects.toThrow(/call sheypoor_list_categories/i);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("retries a 429 once and then succeeds", async () => {
    vi.useFakeTimers();
    fetchMock
      .mockResolvedValueOnce(new Response(null, { status: 429 }))
      .mockResolvedValueOnce(jsonResponse(fixture("search-sale.json")));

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
    expect(error).toBeInstanceOf(SheypoorError);
    expect((error as Error).message).toMatch(/rate-limiting/i);
  });

  it("retries a 5xx and reports a server error after three attempts", async () => {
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
    fetchMock.mockImplementation(() => Promise.resolve(jsonResponse(fixture("search-sale.json"))));

    await searchListings({ query: "آپارتمان", city: "tehran" });
    await searchListings({ query: "آپارتمان", city: "tehran" });
    expect(fetchMock).toHaveBeenCalledTimes(1);

    vi.useFakeTimers();
    vi.advanceTimersByTime(60_001);
    await searchListings({ query: "آپارتمان", city: "tehran" });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});

describe("getListing", () => {
  it("maps a sale listing and strips contact details, addresses and coordinates", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(fixture("listing-sale.json")));

    const listing = await getListing(
      "https://www.sheypoor.com/v/sample-apartment-400000001.html?utm_source=share",
    );
    const serialized = JSON.stringify(listing);

    expect(fetchMock.mock.calls[0]?.[0]).toBe(
      "https://www.sheypoor.com/api/v10.0.0/listings/400000001",
    );
    expect(listing.token).toBe("400000001");
    expect(listing.url).toBe("https://www.sheypoor.com/v/sample-apartment-400000001.html");
    expect(listing.title).toBe("آپارتمان نمونه ۱۱۳ متری در الهیه");
    expect(listing.price).toEqual({
      label: null,
      amount_text: "12500000000",
      amount_toman: 12_500_000_000,
      currency: "تومان",
    });
    expect(listing.prices).toHaveLength(1);
    expect(listing.location).toEqual({
      province: "استان تهران",
      city: "تهران",
      neighborhood: "الهیه",
    });
    expect(listing.category).toEqual({
      id: 43604,
      top_id: 43603,
      breadcrumb: ["املاک", "خرید و فروش خانه و آپارتمان"],
    });
    expect(listing.attributes).toContainEqual({ name: "متراژ", value: "113" });
    expect(listing.attributes).toContainEqual({ name: "پارکینگ", value: "دارد" });
    expect(listing.image_count).toBe(4);
    expect(listing.posted_time).toBe("لحظاتی پیش");
    expect(listing.added_at).toBe("2026-12-13 16:54:49.3544");

    expect(listing.description).toContain("آپارتمان نمونه ۱۱۳ متری");
    expect(listing.description).toContain("[address removed]");
    expect(listing.description).toContain("[contact removed]");
    expect(listing.description).not.toContain("09123456789");
    expect(listing.description).not.toContain("test@example.com");

    for (const secret of [
      "09123456789",
      "0912XXX6789",
      "test@example.com",
      "خیابان نمونه",
      "35.123456",
      "51.456789",
      "[redacted seller]",
    ]) {
      expect(serialized).not.toContain(secret);
    }
    expect(serialized).not.toContain('"phone"');
    expect(serialized).not.toContain('"seller"');
    expect(serialized).not.toContain('"position"');
  });

  it("returns deposit and rent parsed from attributes for a rental listing", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(fixture("listing-rent.json")));

    const listing = await getListing("400000101");

    expect(listing.price).toEqual({
      label: "رهن",
      amount_text: "500,000,000 تومان",
      amount_toman: 500_000_000,
      currency: "تومان",
    });
    expect(listing.prices).toHaveLength(2);
    expect(listing.prices[1]).toEqual({
      label: "اجاره",
      amount_text: "22,000,000 تومان",
      amount_toman: 22_000_000,
      currency: "تومان",
    });
    expect(listing.location).toEqual({
      province: "استان تهران",
      city: "تهران",
      neighborhood: "نیروی هوایی",
    });
    expect(listing.attributes).toContainEqual({ name: "متراژ", value: "75" });
    expect(listing.attributes).not.toContainEqual(expect.objectContaining({ name: "رهن" }));
    expect(listing.attributes).not.toContainEqual(expect.objectContaining({ name: "اجاره" }));
    expect(listing.image_count).toBe(8);
    expect(listing.description).not.toContain("۰۹۱۲ ۳۴۵ ۶۷۸۹");
  });

  it("accepts tokens and sheypoor.com URLs and rejects other hosts", async () => {
    expect(extractToken("400000001")).toBe("400000001");
    expect(extractToken("https://www.sheypoor.com/v/some-title-400000001.html")).toBe("400000001");
    expect(extractToken("sheypoor.com/v/some-title-400000001.html")).toBe("400000001");

    await expect(getListing("https://example.com/v/some-title-400000001.html")).rejects.toThrow(
      /only sheypoor\.com/i,
    );
    await expect(getListing("https://www.sheypoor.com/s/tehran")).rejects.toThrow(
      /does not contain a listing token/i,
    );
    await expect(getListing("https://www.sheypoor.com/v/no-number.html")).rejects.toThrow(
      /does not contain a numeric listing token/i,
    );
    await expect(getListing("not a token!")).rejects.toThrow(/not a valid/i);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("explains an unknown token or removed listing on 404", async () => {
    fetchMock.mockResolvedValueOnce(
      jsonResponse(
        { errors: [{ status: "404", code: "NOT_FOUND", title: "آگهی مورد نظر یافت نشد" }] },
        404,
      ),
    );

    const error = await getListing("999999999").catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(SheypoorError);
    expect((error as Error).message).toMatch(/listing not found/i);
    expect((error as Error).message).toMatch(/check the token/i);
  });
});

describe("static lists and tool handlers", () => {
  it("returns maintained categories", () => {
    const result = listCategories();
    expect(result.categories.length).toBeGreaterThan(5);
    expect(result.categories).toContainEqual(
      expect.objectContaining({ slug: "real-estate", name: "املاک" }),
    );
    expect(result.categories).toContainEqual(
      expect.objectContaining({ slug: "vehicles", id: "43626" }),
    );
    expect(result.source).toContain("verified");
  });

  it("returns verified cities", () => {
    const result = listCities();
    expect(result.cities).toContainEqual({
      slug: "tehran",
      name: "تهران",
      aliases: [],
    });
    expect(result.cities).toContainEqual(
      expect.objectContaining({ slug: "bandar-abbas", name: "بندرعباس" }),
    );
    expect(result.cities.length).toBeGreaterThan(30);
  });

  it("wraps success as pretty JSON and errors as actionable text", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(fixture("search-sale.json")));

    const success = await handleSearchListings({ query: "آپارتمان", city: "tehran" });
    expect(success.isError).toBeUndefined();
    const parsed = JSON.parse(success.content[0]?.text ?? "{}") as {
      source?: string;
      count?: number;
    };
    expect(parsed.source).toContain("sheypoor.com");
    expect(parsed.count).toBe(3);

    const failure = await handleGetListing("https://example.com/nope");
    expect(failure.isError).toBe(true);
    expect(failure.content[0]?.text).toMatch(/^Error: /);
    expect(failure.content[0]?.text).toMatch(/only sheypoor\.com/i);
  });

  it("exposes static tool handlers", () => {
    expect(JSON.parse(handleListCategories().content[0]?.text ?? "{}")).toHaveProperty(
      "categories",
    );
    expect(JSON.parse(handleListCities().content[0]?.text ?? "{}")).toHaveProperty("cities");
  });
});
