import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  CACHE_TTL_MS,
  TsetmcError,
  clearCache,
  getHistory,
  getMarketOverview,
  getQuote,
  historyEndpoint,
  identityEndpoint,
  isInstrumentId,
  marketOverviewEndpoint,
  quoteEndpoint,
  resolveInstrument,
  searchEndpoint,
  searchSymbols,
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

const FOLD_ID = "46348559193224090";
const TOSKA_ID = "56871139881800017";
const KHODRO_ID = "65883838195688438";
const ZWNJ_QUERY = "ایران‌ خودرو";

const searchFixture = fixture<unknown>("search.json");
const searchZwnjFixture = fixture<unknown>("search-zwnj.json");
const quoteFixture = fixture<unknown>("quote.json");
const historyFixture = fixture<unknown>("history.json");
const foldIdentityFixture = fixture<unknown>("identity-fold.json");
const toskaIdentityFixture = fixture<unknown>("identity-toska.json");
const khodroIdentityFixture = fixture<unknown>("identity-khodro.json");
const overviewTseFixture = fixture<unknown>("market-overview-tse.json");
const overviewIfbFixture = fixture<unknown>("market-overview-ifb.json");

let fetchMock: ReturnType<typeof vi.fn<typeof fetch>>;

function isSearch(url: string): boolean {
  return url.includes("/api/Instrument/GetInstrumentSearch/");
}

function isIdentity(url: string): boolean {
  return url.includes("/api/Instrument/GetInstrumentIdentity/");
}

function isQuote(url: string): boolean {
  return url.includes("/api/ClosingPrice/GetClosingPriceInfo/");
}

function isHistory(url: string): boolean {
  return url.includes("/api/ClosingPrice/GetClosingPriceDailyList/");
}

function identityFor(url: string): unknown {
  if (url.includes(FOLD_ID)) return foldIdentityFixture;
  if (url.includes(TOSKA_ID)) return toskaIdentityFixture;
  if (url.includes(KHODRO_ID)) return khodroIdentityFixture;
  return { instrumentIdentity: null };
}

function routeLiveFixture(url: string): Response {
  if (isSearch(url)) return jsonResponse(searchFixture);
  if (isIdentity(url)) return jsonResponse(identityFor(url));
  if (isQuote(url)) return jsonResponse(quoteFixture);
  if (isHistory(url)) return jsonResponse(historyFixture);
  if (url.endsWith("/1")) return jsonResponse(overviewTseFixture);
  if (url.endsWith("/2")) return jsonResponse(overviewIfbFixture);
  return new Response("", { status: 404 });
}

function callsMatching(predicate: (url: string) => boolean): string[] {
  return fetchMock.mock.calls.map((call) => String(call[0])).filter((url) => predicate(url));
}

beforeEach(() => {
  clearCache();
  fetchMock = vi.fn<typeof fetch>();
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("isInstrumentId", () => {
  it("accepts numeric insCodes and rejects symbols", () => {
    expect(isInstrumentId(FOLD_ID)).toBe(true);
    expect(isInstrumentId("فولاد")).toBe(false);
    expect(isInstrumentId("123")).toBe(false);
  });
});

describe("tsetmc_search_symbol", () => {
  it("maps search results and enriches ISIN from the identity endpoint", async () => {
    fetchMock.mockImplementation((input) => Promise.resolve(routeLiveFixture(String(input))));

    const result = await searchSymbols({ query: "فولاد" });

    expect(result.query).toBe("فولاد");
    expect(result.total_matches).toBe(2);
    expect(result.count).toBe(2);
    expect(result.source).toBe(searchEndpoint("فولاد"));
    expect(Number.isNaN(Date.parse(result.retrieved_at))).toBe(false);

    const first = result.symbols[0];
    expect(first).toEqual({
      id: FOLD_ID,
      ticker: "فولاد",
      name: "فولاد مباركه اصفهان",
      market: "بازار بورس",
      board: "بازار اول (تابلوی اصلی) بورس",
      isin: "IRO1FOLD0009",
    });
    expect(result.symbols[1]?.isin).toBe("IRT1TSCA0002");

    expect(callsMatching(isSearch)).toEqual([searchEndpoint("فولاد")]);
    expect(callsMatching(isIdentity)).toHaveLength(2);
  });

  it("respects the limit", async () => {
    fetchMock.mockImplementation((input) => Promise.resolve(routeLiveFixture(String(input))));

    const result = await searchSymbols({ query: "فولاد", limit: 1 });

    expect(result.count).toBe(1);
    expect(result.total_matches).toBe(2);
    expect(callsMatching(isIdentity)).toHaveLength(1);
  });

  it("retries a spaced name with a ZWNJ variant and reports query_used", async () => {
    fetchMock.mockImplementation((input) => {
      const url = String(input);
      if (url === searchEndpoint(ZWNJ_QUERY)) {
        return Promise.resolve(jsonResponse(searchZwnjFixture));
      }
      if (isSearch(url)) {
        return Promise.resolve(jsonResponse({ instrumentSearch: [] }));
      }
      return Promise.resolve(jsonResponse(identityFor(url)));
    });

    const result = await searchSymbols({ query: "ایران خودرو", limit: 1 });

    expect(result.query).toBe("ایران خودرو");
    expect(result.query_used).toBe(ZWNJ_QUERY);
    expect(result.count).toBe(1);
    expect(result.symbols[0]).toMatchObject({
      id: KHODRO_ID,
      ticker: "خودرو",
      name: "ايران‌ خودرو",
      isin: "IRO1IKCO0008",
    });
    expect(callsMatching(isSearch)).toEqual([
      searchEndpoint("ایران خودرو"),
      searchEndpoint(ZWNJ_QUERY),
    ]);
  });

  it("returns an empty list when nothing matches", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse({ instrumentSearch: [] }));

    const result = await searchSymbols({ query: "zzzzzzzz" });

    expect(result.symbols).toEqual([]);
    expect(result.count).toBe(0);
    expect(result.total_matches).toBe(0);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("rejects an empty query without calling the API", async () => {
    await expect(searchSymbols({ query: "  " })).rejects.toMatchObject({
      code: "invalid_input",
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("rejects an out-of-range limit", async () => {
    await expect(searchSymbols({ query: "فولاد", limit: 21 })).rejects.toMatchObject({
      code: "invalid_input",
    });
  });

  it("turns a 404 into an actionable not-found error", async () => {
    fetchMock.mockResolvedValue(new Response("", { status: 404 }));

    await expect(searchSymbols({ query: "فولاد" })).rejects.toMatchObject({
      code: "not_found",
      status: 404,
    });
    await expect(searchSymbols({ query: "فولاد" })).rejects.toThrow(/Search for the symbol/);
  });

  it("retries a 429 twice with backoff, then succeeds", async () => {
    vi.useFakeTimers();
    let searchCalls = 0;

    fetchMock.mockImplementation((input) => {
      const url = String(input);
      if (isSearch(url)) {
        searchCalls += 1;
        if (searchCalls <= 2) return Promise.resolve(new Response("", { status: 429 }));
        return Promise.resolve(jsonResponse(searchFixture));
      }
      return Promise.resolve(jsonResponse(identityFor(url)));
    });

    const pending = searchSymbols({ query: "فولاد" });
    await vi.advanceTimersByTimeAsync(5_000);
    const result = await pending;

    expect(searchCalls).toBe(3);
    expect(result.symbols).toHaveLength(2);
  });

  it("reports malformed JSON as an unexpected response", async () => {
    fetchMock.mockImplementation(() =>
      Promise.resolve(new Response("<html>not json</html>", { status: 200 })),
    );

    await expect(searchSymbols({ query: "فولاد" })).rejects.toMatchObject({
      code: "invalid_response",
    });
    await expect(searchSymbols({ query: "فولاد" })).rejects.toThrow(/non-JSON response/);
  });

  it("still returns search results when ISIN enrichment fails", async () => {
    fetchMock.mockImplementation((input) => {
      const url = String(input);
      if (isSearch(url)) return Promise.resolve(jsonResponse(searchFixture));
      return Promise.resolve(new Response("", { status: 500 }));
    });

    const result = await searchSymbols({ query: "فولاد", limit: 1 });

    expect(result.symbols).toHaveLength(1);
    expect(result.symbols[0]?.isin).toBeNull();
  });
});

describe("resolveInstrument", () => {
  it("keeps metadata for a numeric id when identity lookup fails", async () => {
    fetchMock.mockResolvedValue(new Response("", { status: 500 }));

    const instrument = await resolveInstrument(FOLD_ID);

    expect(instrument).toEqual({
      id: FOLD_ID,
      ticker: null,
      name: null,
      market: null,
      board: null,
      isin: null,
    });
    expect(callsMatching(isIdentity)).toEqual([identityEndpoint(FOLD_ID)]);
  });

  it("prefers an exact ticker match over the first search result", async () => {
    const search = structuredClone(searchFixture) as {
      instrumentSearch: Array<Record<string, unknown>>;
    };
    search.instrumentSearch.reverse();
    fetchMock.mockImplementation((input) => {
      const url = String(input);
      if (isSearch(url)) return Promise.resolve(jsonResponse(search));
      if (isIdentity(url)) return Promise.resolve(jsonResponse(identityFor(url)));
      return Promise.resolve(new Response("", { status: 404 }));
    });

    const instrument = await resolveInstrument("فولاد");

    expect(instrument.id).toBe(FOLD_ID);
    expect(instrument.ticker).toBe("فولاد");
  });

  it("resolves a spaced name through the ZWNJ fallback", async () => {
    fetchMock.mockImplementation((input) => {
      const url = String(input);
      if (url === searchEndpoint(ZWNJ_QUERY)) {
        return Promise.resolve(jsonResponse(searchZwnjFixture));
      }
      if (isSearch(url)) {
        return Promise.resolve(jsonResponse({ instrumentSearch: [] }));
      }
      if (isIdentity(url)) return Promise.resolve(jsonResponse(identityFor(url)));
      return Promise.resolve(new Response("", { status: 404 }));
    });

    const instrument = await resolveInstrument("ایران خودرو");

    expect(instrument.id).toBe(KHODRO_ID);
    expect(instrument.ticker).toBe("خودرو");
    expect(instrument.isin).toBe("IRO1IKCO0008");
  });

  it("turns an unknown symbol into an actionable not-found error", async () => {
    fetchMock.mockResolvedValue(jsonResponse({ instrumentSearch: [] }));

    await expect(resolveInstrument("ناموجود")).rejects.toMatchObject({ code: "not_found" });
    await expect(resolveInstrument("ناموجود")).rejects.toThrow(/tsetmc_search_symbol/);
  });
});

describe("tsetmc_get_quote", () => {
  it("maps a quote by numeric id and computes the change", async () => {
    fetchMock.mockImplementation((input) => Promise.resolve(routeLiveFixture(String(input))));

    const quote = await getQuote(FOLD_ID);

    expect(quote.id).toBe(FOLD_ID);
    expect(quote.isin).toBe("IRO1FOLD0009");
    expect(quote.ticker).toBe("فولاد");
    expect(quote.name).toBe("فولاد مباركه اصفهان");
    expect(quote.market).toBeNull();
    expect(quote.last_price).toBe(5980);
    expect(quote.close).toBe(5970);
    expect(quote.open).toBe(5800);
    expect(quote.high).toBe(5980);
    expect(quote.low).toBe(5790);
    expect(quote.yesterday_close).toBe(5810);
    expect(quote.change).toBe(170);
    expect(quote.change_percent).toBe(2.926);
    expect(quote.volume).toBe(2727265981);
    expect(quote.value).toBe(16279613713640);
    expect(quote.trades).toBe(30935);
    expect(quote.date).toBe("2026-12-13");
    expect(quote.time).toBe("12:30:00");
    expect(quote.market_state).toBe("مجاز");
    expect(quote.market_state_code).toBe("A");
    expect(quote.under_supervision).toBe(true);
    expect(quote.currency).toBe("IRR");
    expect(quote.source).toBe(quoteEndpoint(FOLD_ID));
    expect(Number.isNaN(Date.parse(quote.retrieved_at))).toBe(false);

    expect(callsMatching(isQuote)).toEqual([quoteEndpoint(FOLD_ID)]);
  });

  it("resolves a symbol, enriches its ISIN, then fetches the quote", async () => {
    fetchMock.mockImplementation((input) => Promise.resolve(routeLiveFixture(String(input))));

    const quote = await getQuote("فولاد");

    expect(quote.id).toBe(FOLD_ID);
    expect(quote.isin).toBe("IRO1FOLD0009");
    expect(quote.market).toBe("بازار بورس");
    expect(callsMatching(isSearch)).toHaveLength(1);
    expect(callsMatching(isIdentity)).toHaveLength(1);
    expect(callsMatching(isQuote)).toEqual([quoteEndpoint(FOLD_ID)]);
  });

  it("turns a 404 into an actionable not-found error", async () => {
    fetchMock.mockImplementation((input) => {
      const url = String(input);
      if (isIdentity(url)) return Promise.resolve(new Response("", { status: 404 }));
      return Promise.resolve(new Response("", { status: 404 }));
    });

    await expect(getQuote(FOLD_ID)).rejects.toMatchObject({
      code: "not_found",
      status: 404,
    });
    await expect(getQuote(FOLD_ID)).rejects.toThrow(/tsetmc_search_symbol/);
  });

  it("retries a 429 twice with backoff, then succeeds", async () => {
    vi.useFakeTimers();
    let quoteCalls = 0;

    fetchMock.mockImplementation((input) => {
      const url = String(input);
      if (isIdentity(url)) return Promise.resolve(jsonResponse(identityFor(url)));
      if (isQuote(url)) {
        quoteCalls += 1;
        if (quoteCalls <= 2) return Promise.resolve(new Response("", { status: 429 }));
        return Promise.resolve(jsonResponse(quoteFixture));
      }
      return Promise.resolve(new Response("", { status: 404 }));
    });

    const pending = getQuote(FOLD_ID);
    await vi.advanceTimersByTimeAsync(5_000);
    const quote = await pending;

    expect(quoteCalls).toBe(3);
    expect(quote.last_price).toBe(5980);
  });

  it("reports malformed JSON as an unexpected response", async () => {
    fetchMock.mockImplementation((input) => {
      const url = String(input);
      if (isIdentity(url)) return Promise.resolve(jsonResponse(identityFor(url)));
      return Promise.resolve(new Response("<html>not json</html>", { status: 200 }));
    });

    await expect(getQuote(FOLD_ID)).rejects.toMatchObject({ code: "invalid_response" });
    await expect(getQuote(FOLD_ID)).rejects.toThrow(/non-JSON response/);
  });

  it("reports a response with the wrong shape", async () => {
    fetchMock.mockImplementation((input) => {
      const url = String(input);
      if (isIdentity(url)) return Promise.resolve(jsonResponse(identityFor(url)));
      return Promise.resolve(jsonResponse({ closingPriceInfo: null }));
    });

    await expect(getQuote(FOLD_ID)).rejects.toMatchObject({ code: "invalid_response" });
  });

  it("rejects an empty input without calling the API", async () => {
    await expect(getQuote("  ")).rejects.toMatchObject({ code: "invalid_input" });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("caches identity and quote GETs for 60 seconds", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-13T00:00:00.000Z"));
    fetchMock.mockImplementation((input) => Promise.resolve(routeLiveFixture(String(input))));

    const first = await getQuote(FOLD_ID);
    const second = await getQuote(FOLD_ID);

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(callsMatching(isIdentity)).toHaveLength(1);
    expect(callsMatching(isQuote)).toHaveLength(1);
    expect(second.retrieved_at).toBe(first.retrieved_at);

    vi.advanceTimersByTime(CACHE_TTL_MS + 1);
    await getQuote(FOLD_ID);
    expect(callsMatching(isQuote)).toHaveLength(2);
  });
});

describe("tsetmc_get_history", () => {
  it("maps daily OHLCV rows for the requested row count", async () => {
    fetchMock.mockImplementation((input) => Promise.resolve(routeLiveFixture(String(input))));

    const history = await getHistory(FOLD_ID, 5);

    expect(history.id).toBe(FOLD_ID);
    expect(history.isin).toBe("IRO1FOLD0009");
    expect(history.ticker).toBe("فولاد");
    expect(history.requested_rows).toBe(5);
    expect(history.count).toBe(3);
    expect(history.order).toBe("newest_first");
    expect(history.currency).toBe("IRR");
    expect(history.source).toBe(historyEndpoint(FOLD_ID, 5));
    expect(Number.isNaN(Date.parse(history.retrieved_at))).toBe(false);

    const first = history.rows[0];
    expect(first).toEqual({
      date: "2026-12-12",
      time: "12:29:58",
      open: 6090,
      high: 6090,
      low: 5790,
      close: 5810,
      last: 5820,
      yesterday_close: 5960,
      change: -140,
      change_percent: -2.349,
      volume: 2226487339,
      value: 12934739896940,
      trades: 40002,
    });
    expect(history.rows[1]?.date).toBe("2026-12-09");
  });

  it("uses 30 trading days by default", async () => {
    fetchMock.mockImplementation((input) => Promise.resolve(routeLiveFixture(String(input))));

    const history = await getHistory(FOLD_ID);

    expect(history.requested_rows).toBe(30);
    expect(history.source).toBe(historyEndpoint(FOLD_ID, 30));
  });

  it("returns an empty row list when the instrument has no history", async () => {
    fetchMock.mockImplementation((input) => {
      const url = String(input);
      if (isIdentity(url)) return Promise.resolve(jsonResponse(identityFor(url)));
      if (isHistory(url)) return Promise.resolve(jsonResponse({ closingPriceDaily: [] }));
      return Promise.resolve(new Response("", { status: 404 }));
    });

    const history = await getHistory(FOLD_ID, 5);

    expect(history.rows).toEqual([]);
    expect(history.count).toBe(0);
  });

  it("rejects invalid days without calling the API", async () => {
    await expect(getHistory(FOLD_ID, 0)).rejects.toMatchObject({ code: "invalid_input" });
    await expect(getHistory(FOLD_ID, 201)).rejects.toMatchObject({ code: "invalid_input" });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("surfaces HTTP errors from the history endpoint", async () => {
    fetchMock.mockImplementation((input) => {
      const url = String(input);
      if (isIdentity(url)) return Promise.resolve(jsonResponse(identityFor(url)));
      if (isHistory(url)) return Promise.resolve(new Response("", { status: 404 }));
      return Promise.resolve(new Response("", { status: 404 }));
    });

    await expect(getHistory(FOLD_ID, 5)).rejects.toMatchObject({
      code: "not_found",
      status: 404,
    });
  });
});

describe("tsetmc_market_overview", () => {
  it("maps the Tehran Stock Exchange and Iran Fara Bourse feeds", async () => {
    fetchMock.mockImplementation((input) => Promise.resolve(routeLiveFixture(String(input))));

    const overview = await getMarketOverview();

    expect(overview.markets).toHaveLength(2);
    expect(overview.unavailable).toEqual([]);
    expect(overview.sources).toEqual([marketOverviewEndpoint(1), marketOverviewEndpoint(2)]);
    expect(overview.source).toBe(marketOverviewEndpoint(1));
    expect(Number.isNaN(Date.parse(overview.retrieved_at))).toBe(false);

    const tse = overview.markets[0];
    expect(tse).toMatchObject({
      market_code: 1,
      market: "بورس",
      index_last_value: 10124182.2,
      index_change: 203065.96,
      equal_weighted_index: 3100986.56,
      equal_weighted_change: 63855.73,
      trades: 1137389,
      value: 687031953576531,
      volume: 89574247784,
      market_value: Number("293274347762895320"),
      base_market_value: null,
      date: "2026-12-13",
      time: "17:15:39",
      market_state: "بسته",
      market_state_code: "N",
    });
    expect(tse?.index_change_percent).toBeCloseTo(2.0468, 3);

    const ifb = overview.markets[1];
    expect(ifb).toMatchObject({
      market_code: 2,
      market: "فرابورس",
      index_last_value: 93483.87,
      index_change: 1795.06,
      equal_weighted_index: null,
      equal_weighted_change: null,
      base_market_value: Number("11335220761419603"),
    });
    expect(ifb?.index_change_percent).toBeCloseTo(1.9575, 3);
  });

  it("returns the available feed and reports the other as unavailable", async () => {
    fetchMock.mockImplementation((input) => {
      const url = String(input);
      if (url.endsWith("/1")) return Promise.resolve(jsonResponse(overviewTseFixture));
      return Promise.resolve(new Response("", { status: 404 }));
    });

    const overview = await getMarketOverview();

    expect(overview.markets).toHaveLength(1);
    expect(overview.markets[0]?.market).toBe("بورس");
    expect(overview.unavailable).toHaveLength(1);
    expect(overview.unavailable[0]).toMatchObject({
      market_code: 2,
      market: "فرابورس",
    });
    expect(overview.unavailable[0]?.error).toMatch(/404/);
  });

  it("throws when both feeds fail", async () => {
    fetchMock.mockResolvedValue(new Response("", { status: 404 }));

    await expect(getMarketOverview()).rejects.toBeInstanceOf(TsetmcError);
    await expect(getMarketOverview()).rejects.toMatchObject({ code: "not_found" });
  });
});
