import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  API_ENDPOINT,
  CACHE_TTL_MS,
  SUMMARY_ENDPOINT,
  WikipediaError,
  clearCache,
  getPage,
  getRelated,
  getSummary,
  searchWikipedia,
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

interface SearchFixture {
  query: { searchinfo: { totalhits: number }; search: unknown[] };
}

interface PageFixture {
  query: { pages: Array<Record<string, unknown>> };
}

interface RelatedFixture {
  query: { search: unknown[] };
}

const searchFixture = fixture<SearchFixture>("search.json");
const summaryFixture = fixture<Record<string, unknown>>("summary.json");
const summaryFallbackFixture = fixture<PageFixture>("summary-fallback.json");
const pageFixture = fixture<PageFixture>("page.json");
const sectionsFixture = fixture<Record<string, unknown>>("sections.json");
const missingFixture = fixture<PageFixture>("missing.json");
const relatedResolveFixture = fixture<PageFixture>("related-resolve.json");
const relatedFixture = fixture<RelatedFixture>("related.json");
const summaryMissingFixture = fixture<Record<string, unknown>>("summary-missing.json");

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

function calledUrl(index: number): URL {
  return new URL(String(fetchMock.mock.calls[index]?.[0]));
}

async function captureError(action: () => Promise<unknown>): Promise<unknown> {
  try {
    await action();
  } catch (error) {
    return error;
  }
  throw new Error("Expected the action to reject");
}

describe("wikipedia_search", () => {
  it("maps a live-shaped search response and strips HTML from snippets", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(searchFixture));

    const result = await searchWikipedia({ query: "  ایران  ", limit: 2 });

    const called = calledUrl(0);
    expect(`${called.origin}${called.pathname}`).toBe(API_ENDPOINT);
    expect(called.searchParams.get("action")).toBe("query");
    expect(called.searchParams.get("list")).toBe("search");
    expect(called.searchParams.get("srsearch")).toBe("ایران");
    expect(called.searchParams.get("srlimit")).toBe("2");

    expect(result.query).toBe("ایران");
    expect(result.limit).toBe(2);
    expect(result.total_hits).toBe(203272);
    expect(result.results).toHaveLength(2);
    expect(result.results[0]?.title).toBe("ایران");
    expect(result.results[0]?.pageid).toBe(163930);
    expect(result.results[0]?.snippet).not.toContain("<span");
    expect(result.results[0]?.snippet).toContain("ایران");
    expect(result.results[0]?.url).toBe(
      "https://fa.wikipedia.org/wiki/%D8%A7%DB%8C%D8%B1%D8%A7%D9%86",
    );
    expect(result.source).toBe(API_ENDPOINT);
    expect(Number.isNaN(Date.parse(result.retrieved_at))).toBe(false);
  });

  it("returns an empty list when the search has no hits", async () => {
    const empty = structuredClone(searchFixture);
    empty.query.search = [];
    empty.query.searchinfo.totalhits = 0;
    fetchMock.mockResolvedValueOnce(jsonResponse(empty));

    const result = await searchWikipedia({ query: "zzzzzzzz" });

    expect(result.results).toEqual([]);
    expect(result.total_hits).toBe(0);
  });

  it("rejects an empty query and an out-of-range limit", async () => {
    await expect(searchWikipedia({ query: "   " })).rejects.toMatchObject({
      code: "invalid_input",
    });
    await expect(searchWikipedia({ query: "ایران", limit: 0 })).rejects.toMatchObject({
      code: "invalid_input",
    });
    await expect(searchWikipedia({ query: "ایران", limit: 51 })).rejects.toMatchObject({
      code: "invalid_input",
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("wikipedia_summary", () => {
  it("maps the REST summary endpoint", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(summaryFixture));

    const summary = await getSummary("حافظ");

    const called = calledUrl(0);
    expect(`${called.origin}${called.pathname}`).toBe(
      `${SUMMARY_ENDPOINT}/${encodeURIComponent("حافظ")}`,
    );
    expect(summary.title).toBe("حافظ");
    expect(summary.type).toBe("standard");
    expect(summary.description).toBe("شاعر و عارف ایرانی");
    expect(summary.extract).toContain("خواجه");
    expect(summary.thumbnail?.url).toContain("thumb.wikimedia.org");
    expect(summary.thumbnail?.width).toBe(330);
    expect(summary.page_url).toContain("https://fa.wikipedia.org/wiki/");
    expect(summary.pageid).toBe(44114);
    expect(summary.source).toBe(SUMMARY_ENDPOINT);
    expect(Number.isNaN(Date.parse(summary.retrieved_at))).toBe(false);
  });

  it("turns a REST 404 into an actionable not-found error without falling back", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(summaryMissingFixture, 404));

    const error = await captureError(() => getSummary("صفحه‌ای که وجود ندارد"));

    expect(error).toBeInstanceOf(WikipediaError);
    expect(error).toMatchObject({ code: "not_found", status: 404 });
    expect((error as Error).message).toMatch(/wikipedia_search/);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("falls back to the action API when the REST endpoint fails", async () => {
    fetchMock
      .mockResolvedValueOnce(new Response("", { status: 403 }))
      .mockResolvedValueOnce(jsonResponse(summaryFallbackFixture));

    const summary = await getSummary("حافظ");

    expect(fetchMock).toHaveBeenCalledTimes(2);
    const fallback = calledUrl(1);
    expect(fallback.searchParams.get("action")).toBe("query");
    expect(fallback.searchParams.get("prop")).toContain("extracts");
    expect(summary.title).toBe("حافظ");
    expect(summary.description).toBe("شاعر و عارف ایرانی");
    expect(summary.extract).toContain("خواجه");
    expect(summary.thumbnail?.url).toContain("thumb.wikimedia.org");
    expect(summary.source).toBe(API_ENDPOINT);
  });
});

describe("wikipedia_get_page", () => {
  it("maps the page, sections, links, and categories", async () => {
    fetchMock
      .mockResolvedValueOnce(jsonResponse(pageFixture))
      .mockResolvedValueOnce(jsonResponse(sectionsFixture));

    const page = await getPage({ title: "حافظ", maxExtractChars: 600 });

    expect(fetchMock).toHaveBeenCalledTimes(2);

    const pageCall = calledUrl(0);
    expect(pageCall.searchParams.get("action")).toBe("query");
    expect(pageCall.searchParams.get("prop")).toContain("extracts");
    expect(pageCall.searchParams.get("titles")).toBe("حافظ");
    expect(pageCall.searchParams.get("exlimit")).toBe("1");
    expect(pageCall.searchParams.get("exchars")).toBeNull();

    const sectionsCall = calledUrl(1);
    expect(sectionsCall.searchParams.get("action")).toBe("parse");
    expect(sectionsCall.searchParams.get("prop")).toBe("tocdata");
    expect(sectionsCall.searchParams.get("page")).toBe("حافظ");

    expect(page.title).toBe("حافظ");
    expect(page.pageid).toBe(44114);
    expect(page.page_url).toContain("https://fa.wikipedia.org/wiki/");
    expect(page.extract).toHaveLength(600);
    expect(page.extract_truncated).toBe(true);
    expect(page.sections).toHaveLength(5);
    expect(page.sections[0]).toEqual({
      level: 1,
      title: "زمینهٔ تاریخی",
      anchor: "زمینهٔ_تاریخی",
      number: "۱",
    });
    expect(page.sections_error).toBeNull();
    expect(page.links[0]).toBe("آتشکدهٔ آذر");
    expect(page.categories[0]).toBe("اهالی شیراز");
    expect(page.last_modified).toBe("2026-11-25T13:27:21Z");
    expect(page.last_revision_id).toBe(45044119);
    expect(page.length_bytes).toBe(284869);
    expect(page.source).toBe(API_ENDPOINT);
  });

  it("turns a missing page into a not-found error without fetching sections", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(missingFixture));

    const error = await captureError(() => getPage({ title: "صفحه‌ای که قطعا وجود ندارد" }));

    expect(error).toBeInstanceOf(WikipediaError);
    expect(error).toMatchObject({ code: "not_found" });
    expect((error as Error).message).toMatch(/wikipedia_search/);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("keeps the page when section loading fails and reports the error", async () => {
    fetchMock
      .mockResolvedValueOnce(jsonResponse(pageFixture))
      .mockResolvedValueOnce(new Response("", { status: 403 }));

    const page = await getPage({ title: "حافظ", maxExtractChars: 600 });

    expect(page.sections).toEqual([]);
    expect(page.sections_error).toMatch(/HTTP 403/);
    expect(page.extract.length).toBe(600);
  });

  it("rejects an out-of-range max_extract_chars", async () => {
    await expect(getPage({ title: "حافظ", maxExtractChars: 10 })).rejects.toMatchObject({
      code: "invalid_input",
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("wikipedia_related", () => {
  it("resolves the title, filters the source page, and returns related pages", async () => {
    const withSource = structuredClone(relatedFixture);
    withSource.query.search.unshift({
      ns: 0,
      title: "حافظ",
      pageid: 44114,
      wordcount: 1,
      snippet: "حافظ",
      timestamp: "2026-11-25T13:27:21Z",
    });

    fetchMock
      .mockResolvedValueOnce(jsonResponse(relatedResolveFixture))
      .mockResolvedValueOnce(jsonResponse(withSource));

    const result = await getRelated({ title: "حافظ", limit: 3 });

    expect(fetchMock).toHaveBeenCalledTimes(2);
    const resolveCall = calledUrl(0);
    expect(resolveCall.searchParams.get("prop")).toBe("info");
    expect(resolveCall.searchParams.get("titles")).toBe("حافظ");

    const relatedCall = calledUrl(1);
    expect(relatedCall.searchParams.get("list")).toBe("search");
    expect(relatedCall.searchParams.get("srsearch")).toBe("morelike:حافظ");
    expect(relatedCall.searchParams.get("srlimit")).toBe("4");

    expect(result.title).toBe("حافظ");
    expect(result.results).toHaveLength(3);
    expect(result.results.map((hit) => hit.pageid)).not.toContain(44114);
    expect(result.results[0]?.title).toBe("صبح است ساقیا قدحی پرشراب کن");
    expect(result.results[0]?.url).toContain("https://fa.wikipedia.org/wiki/");
    expect(result.source).toBe(API_ENDPOINT);
  });

  it("reports a missing source page", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(missingFixture));

    await expect(getRelated({ title: "صفحه‌ای که قطعا وجود ندارد" })).rejects.toMatchObject({
      code: "not_found",
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});

describe("HTTP behaviour", () => {
  it("retries 429 twice with backoff, then succeeds", async () => {
    vi.useFakeTimers();
    fetchMock
      .mockResolvedValueOnce(new Response("", { status: 429 }))
      .mockResolvedValueOnce(new Response("", { status: 429 }))
      .mockResolvedValueOnce(jsonResponse(searchFixture));

    const pending = searchWikipedia({ query: "ایران", limit: 2 });
    await vi.advanceTimersByTimeAsync(5_000);
    const result = await pending;

    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(result.results).toHaveLength(2);
  });

  it("reports a rate-limit error after exhausting retries", async () => {
    vi.useFakeTimers();
    fetchMock.mockResolvedValue(new Response("", { status: 429 }));

    const assertion = expect(searchWikipedia({ query: "ایران" })).rejects.toMatchObject({
      code: "rate_limited",
      status: 429,
    });
    await vi.advanceTimersByTimeAsync(5_000);
    await assertion;
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it("reports malformed JSON as an invalid response", async () => {
    fetchMock.mockResolvedValueOnce(
      new Response("<html>not json</html>", {
        status: 200,
        headers: { "content-type": "text/html" },
      }),
    );

    const error = await captureError(() => searchWikipedia({ query: "ایران" }));

    expect(error).toMatchObject({ code: "invalid_response" });
    expect((error as Error).message).toMatch(/non-JSON response/);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("reports a network failure as a network error", async () => {
    fetchMock.mockRejectedValueOnce(new TypeError("fetch failed"));

    const error = await captureError(() => searchWikipedia({ query: "ایران" }));

    expect(error).toBeInstanceOf(WikipediaError);
    expect(error).toMatchObject({ code: "network_error" });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("caches a GET for five minutes", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-13T00:00:00.000Z"));
    fetchMock.mockImplementation(() => Promise.resolve(jsonResponse(searchFixture)));

    const first = await searchWikipedia({ query: "ایران", limit: 2 });
    const second = await searchWikipedia({ query: "ایران", limit: 2 });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(second.retrieved_at).toBe(first.retrieved_at);

    vi.advanceTimersByTime(CACHE_TTL_MS + 1);
    await searchWikipedia({ query: "ایران", limit: 2 });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});
