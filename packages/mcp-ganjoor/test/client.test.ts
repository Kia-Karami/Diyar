import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  CACHE_TTL_MS,
  GanjoorError,
  POETS_ENDPOINT,
  SEARCH_ENDPOINT,
  clearCache,
  getPoem,
  getPoet,
  listPoets,
  poemEndpoint,
  poetEndpoint,
  searchPoems,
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

describe("ganjoor_list_poets", () => {
  it("maps the live-shaped poet list with exact Persian names and lunar-Hijri years", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(fixture("poets.json")));

    const result = await listPoets({});

    expect(String(fetchMock.mock.calls[0]?.[0])).toBe(POETS_ENDPOINT);
    expect(result.count).toBe(3);
    expect(result.total_available).toBe(3);
    expect(result.query).toBeNull();
    expect(result.source).toBe(POETS_ENDPOINT);
    expect(Number.isNaN(Date.parse(result.retrieved_at))).toBe(false);

    const first = result.poets[0];
    expect(first).toMatchObject({
      id: 148,
      name: "آذر بیگدلی",
      nickname: "آذر بیگدلی",
      birth_year_lh: 1134,
      birth_year_valid: true,
      death_year_lh: 1195,
      death_year_valid: true,
      root_category_id: 2738,
      birth_place: "اصفهان",
      url: "https://ganjoor.net/azar",
      image_url: "https://api.ganjoor.net/api/ganjoor/poet/image/azar.gif",
    });
  });

  it("filters by a name fragment and respects the limit", async () => {
    fetchMock.mockResolvedValue(jsonResponse(fixture("poets.json")));

    const filtered = await listPoets({ query: "شیرازی" });
    expect(filtered.count).toBe(1);
    expect(filtered.poets[0]?.name).toBe("آشفتهٔ شیرازی");
    expect(filtered.query).toBe("شیرازی");

    const limited = await listPoets({ limit: 2 });
    expect(limited.poets).toHaveLength(2);
    expect(limited.count).toBe(2);
    expect(limited.total_available).toBe(3);
  });

  it("rejects an out-of-range limit", async () => {
    await expect(listPoets({ limit: 0 })).rejects.toMatchObject({ code: "invalid_input" });
  });
});

describe("ganjoor_get_poet", () => {
  it("returns the profile, root category, and top-level categories", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(fixture("poet.json")));

    const result = await getPoet(2);

    expect(String(fetchMock.mock.calls[0]?.[0])).toBe(poetEndpoint(2));
    expect(result.poet).toMatchObject({
      id: 2,
      name: "حافظ شیرازی",
      nickname: "حافظ",
      birth_year_lh: 726,
      death_year_lh: 792,
      birth_place: "شیراز",
      death_place: "شیراز",
      url: "https://ganjoor.net/hafez",
      image_url: "https://api.ganjoor.net/api/ganjoor/poet/image/hafez.gif",
    });
    expect(result.poet.description).toContain("خواجه شمس‌الدین محمد شیرازی");
    expect(result.root_category).toEqual({
      id: 9,
      title: "حافظ",
      url: "https://ganjoor.net/hafez",
    });
    expect(result.categories).toEqual([
      { id: 24, title: "غزلیات", url: "https://ganjoor.net/hafez/ghazal" },
      { id: 25, title: "قطعات", url: "https://ganjoor.net/hafez/ghete" },
      { id: 26, title: "رباعیات", url: "https://ganjoor.net/hafez/robaee2" },
    ]);
    expect(result.source).toBe(poetEndpoint(2));
  });

  it("rejects a non-positive id", async () => {
    await expect(getPoet(0)).rejects.toMatchObject({ code: "invalid_input" });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("ganjoor_get_poem", () => {
  it("returns exact Persian verses, poet, category path, and page URL", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(fixture("poem.json")));

    const poem = await getPoem(13838);

    const called = new URL(String(fetchMock.mock.calls[0]?.[0]));
    expect(`${called.origin}${called.pathname}`).toBe(poemEndpoint(13838));
    expect(called.searchParams.get("catInfo")).toBe("true");
    expect(called.searchParams.get("navigation")).toBe("false");
    expect(called.searchParams.get("recitations")).toBe("false");

    expect(poem).toMatchObject({
      id: 13838,
      title: "شمارهٔ ۴",
      full_title: "رودکی » قصاید و قطعات » شمارهٔ ۴",
      poet: { id: 12, name: "رودکی سمرقندی" },
      category: { id: 210, title: "قصاید و قطعات" },
      page_url: "https://ganjoor.net/roodaki/baghimande/sh4",
    });
    expect(poem.category.ancestors[0]?.title).toBe("رودکی");
    expect(poem.verses).toHaveLength(4);
    expect(poem.verses[0]).toMatchObject({
      id: 2545176,
      order: 1,
      couplet_index: 0,
      position: 0,
      text: "دلا‌ تا کِی همی جویی منی را",
    });
    expect(poem.verses[1]?.text).toBe("چه داری دوستْ هرزه دشمنی را");
    expect(poem.plain_text).toContain("دل من ارزنی عشق تو کوهی");
    expect(poem.source).toContain(poemEndpoint(13838));
  });

  it("rejects a non-positive id without calling the network", async () => {
    await expect(getPoem(-1)).rejects.toMatchObject({ code: "invalid_input" });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("ganjoor_search", () => {
  it("searches by term and returns ids, metadata, and snippets", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(fixture("search.json")));

    const result = await searchPoems({ query: "عشق" });

    const called = new URL(String(fetchMock.mock.calls[0]?.[0]));
    expect(`${called.origin}${called.pathname}`).toBe(SEARCH_ENDPOINT);
    expect(called.searchParams.get("term")).toBe("عشق");
    expect(called.searchParams.get("PageNumber")).toBe("1");
    expect(called.searchParams.get("PageSize")).toBe("10");

    expect(result.query).toBe("عشق");
    expect(result.count).toBe(2);
    expect(result.results[0]).toMatchObject({
      id: 13838,
      title: "شمارهٔ ۴",
      poet: { id: 12, name: "رودکی سمرقندی" },
      category: { id: 209, title: "رودکی" },
      page_url: "https://ganjoor.net/roodaki/baghimande/sh4",
    });
    expect(result.results[0]?.snippet).toContain("عشق");
    expect(result.results[0]?.matched_lines).toContain("دل من ارزنی عشق تو کوهی");
    expect(result.results[0]?.matched_lines.length).toBeLessThanOrEqual(3);
    expect(result.source).toBe(SEARCH_ENDPOINT);
    expect(result.note).toContain("does not return a total result count");
  });

  it("passes pagination and optional filters to the API", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(fixture("search.json")));

    await searchPoems({ query: "عشق", page: 2, pageSize: 5, poetId: 12, categoryId: 210 });

    const called = new URL(String(fetchMock.mock.calls[0]?.[0]));
    expect(called.searchParams.get("PageNumber")).toBe("2");
    expect(called.searchParams.get("PageSize")).toBe("5");
    expect(called.searchParams.get("poetId")).toBe("12");
    expect(called.searchParams.get("catId")).toBe("210");
  });

  it("returns an empty result set when nothing matches", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse([]));

    const result = await searchPoems({ query: "zzzzzzzz" });

    expect(result.results).toEqual([]);
    expect(result.count).toBe(0);
  });

  it("validates the query, page, and page size", async () => {
    await expect(searchPoems({ query: "   " })).rejects.toMatchObject({
      code: "invalid_input",
    });
    await expect(searchPoems({ query: "عشق", page: 0 })).rejects.toMatchObject({
      code: "invalid_input",
    });
    await expect(searchPoems({ query: "عشق", pageSize: 26 })).rejects.toMatchObject({
      code: "invalid_input",
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("HTTP behavior", () => {
  it("turns a 404 into an actionable not-found error", async () => {
    fetchMock.mockResolvedValue(new Response("", { status: 404 }));

    await expect(getPoem(999999999)).rejects.toMatchObject({
      code: "not_found",
      status: 404,
    });
    await expect(getPoem(999999999)).rejects.toThrow(/numeric id/);
  });

  it("retries a 429 twice with backoff, then succeeds", async () => {
    vi.useFakeTimers();
    fetchMock
      .mockResolvedValueOnce(new Response("", { status: 429 }))
      .mockResolvedValueOnce(new Response("", { status: 429 }))
      .mockResolvedValueOnce(jsonResponse(fixture("poem.json")));

    const pending = getPoem(13838);
    await vi.advanceTimersByTimeAsync(5_000);
    const poem = await pending;

    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(poem.id).toBe(13838);
  });

  it("reports a rate-limit error after exhausting retries", async () => {
    vi.useFakeTimers();
    fetchMock.mockResolvedValue(new Response("", { status: 429 }));

    const assertion = expect(getPoem(13838)).rejects.toMatchObject({
      code: "rate_limited",
      status: 429,
    });
    await vi.advanceTimersByTimeAsync(5_000);
    await assertion;
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it("reports a server error after exhausting 5xx retries", async () => {
    vi.useFakeTimers();
    fetchMock.mockResolvedValue(new Response("", { status: 503 }));

    const assertion = expect(getPoet(2)).rejects.toMatchObject({
      code: "server_error",
      status: 503,
    });
    await vi.advanceTimersByTimeAsync(5_000);
    await assertion;
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it("reports malformed JSON as an invalid response", async () => {
    fetchMock.mockImplementation(() =>
      Promise.resolve(new Response("<html>not json</html>", { status: 200 })),
    );

    await expect(getPoet(2)).rejects.toMatchObject({ code: "invalid_response" });
    await expect(getPoet(2)).rejects.toThrow(/non-JSON response/);
  });

  it("reports a response with the wrong shape as an invalid response", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse({ poet: {}, cat: {} }));

    await expect(getPoet(2)).rejects.toMatchObject({ code: "invalid_response" });
  });

  it("reports a network failure without retrying", async () => {
    fetchMock.mockRejectedValue(new TypeError("fetch failed"));

    await expect(getPoem(13838)).rejects.toMatchObject({ code: "network_error" });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("caches a GET for five minutes", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-13T00:00:00.000Z"));
    fetchMock.mockImplementation(() => Promise.resolve(jsonResponse(fixture("poets.json"))));

    const first = await listPoets({});
    const second = await listPoets({});
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(second.retrieved_at).toBe(first.retrieved_at);

    vi.advanceTimersByTime(CACHE_TTL_MS + 1);
    await listPoets({});
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("uses a distinct cache entry per URL", async () => {
    fetchMock.mockImplementation((input) => {
      const url = String(input);
      if (url === POETS_ENDPOINT) return Promise.resolve(jsonResponse(fixture("poets.json")));
      return Promise.resolve(jsonResponse(fixture("poet.json")));
    });

    await listPoets({});
    await getPoet(2);
    await getPoet(2);

    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});

describe("GanjoorError", () => {
  it("carries a code and status", () => {
    const error = new GanjoorError("not_found", "missing", 404);
    expect(error).toBeInstanceOf(Error);
    expect(error.name).toBe("GanjoorError");
    expect(error.code).toBe("not_found");
    expect(error.status).toBe(404);
  });
});
