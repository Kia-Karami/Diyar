import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  AparatError,
  CACHE_TTL_MS,
  COMMENTS_ENDPOINT,
  SEARCH_ENDPOINT,
  USER_VIDEOS_ENDPOINT,
  VIDEO_ENDPOINT,
  clearCache,
  getComments,
  getVideo,
  listUserVideos,
  normalizeUsername,
  parseVideoHash,
  searchVideos,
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

const searchFixture = fixture<unknown>("search.json");
const searchPage2Fixture = fixture<unknown>("search-page2.json");
const videoFixture = fixture<unknown>("video.json");
const userVideosFixture = fixture<unknown>("user-videos.json");
const commentsFixture = fixture<unknown>("comments.json");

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

describe("parseVideoHash", () => {
  it("accepts bare hashes, video URLs, slug URLs, and embed URLs", () => {
    expect(parseVideoHash("kQ1Mm")).toBe("kQ1Mm");
    expect(parseVideoHash("https://www.aparat.com/v/kQ1Mm")).toBe("kQ1Mm");
    expect(parseVideoHash("https://www.aparat.com/v/kQ1Mm/sample-slug/")).toBe("kQ1Mm");
    expect(
      parseVideoHash("https://www.aparat.com/video/video/embed/videohash/kQ1Mm/vt/frame"),
    ).toBe("kQ1Mm");
  });

  it("rejects other hosts and malformed input", () => {
    expect(() => parseVideoHash("https://example.com/v/kQ1Mm")).toThrow(AparatError);
    expect(() => parseVideoHash("not a hash")).toThrow(/Aparat video hash/);
    expect(() => parseVideoHash("")).toThrow(/Aparat video hash/);
  });
});

describe("normalizeUsername", () => {
  it("accepts plain and @-prefixed usernames and trims trailing slashes", () => {
    expect(normalizeUsername("aparat")).toBe("aparat");
    expect(normalizeUsername("@sample_user/")).toBe("sample_user");
  });

  it("rejects path traversal and invalid usernames", () => {
    expect(() => normalizeUsername("../etc")).toThrow(/valid Aparat username/);
    expect(() => normalizeUsername("has space")).toThrow(/valid Aparat username/);
    expect(() => normalizeUsername("")).toThrow(/username is empty/);
  });
});

describe("aparat_search_videos", () => {
  it("maps a live-shaped search response", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(searchFixture));

    const result = await searchVideos({ query: "نمونه" });

    const called = new URL(String(fetchMock.mock.calls[0]?.[0]));
    expect(`${called.origin}${called.pathname}`).toBe(
      `${SEARCH_ENDPOINT}/${encodeURIComponent("نمونه")}/`,
    );
    expect(called.searchParams.get("type_search")).toBe("search");

    expect(result.query).toBe("نمونه");
    expect(result.page).toBe(1);
    expect(result.has_more).toBe(true);
    expect(result.source).toContain(SEARCH_ENDPOINT);
    expect(Number.isNaN(Date.parse(result.retrieved_at))).toBe(false);

    expect(result.videos).toHaveLength(2);
    const first = result.videos[0];
    expect(first).toMatchObject({
      id: "1001",
      hash: "aaa11",
      title: "ویدیوی نمونه اول",
      duration_seconds: 95,
      views: 1200,
      views_label: "1.2 هزار",
      likes: 12,
      published_at: "2026-11-23T17:20:53+03:30",
      published_label: "2 هفته پیش",
      thumbnail_url: "https://static.cdn.asset.aparat.com/avt/1001.jpg",
      url: "https://www.aparat.com/v/aaa11",
      owner_username: "sample_user",
    });

    const second = result.videos[1];
    expect(second?.id).toBe("1002");
    expect(second?.views).toBe(3456);
    expect(second?.duration_seconds).toBe(240);
    expect(second?.thumbnail_url).toBe("https://static.cdn.asset.aparat.com/avt/1002.jpg");
  });

  it("returns an empty list when Aparat finds nothing", async () => {
    const empty = structuredClone(searchFixture) as {
      data: Array<{ attributes: { link: unknown } }>;
      included?: unknown[];
    };
    delete empty.included;
    const row = empty.data[0];
    if (row !== undefined) row.attributes.link = null;
    fetchMock.mockResolvedValueOnce(jsonResponse(empty));

    const result = await searchVideos({ query: "zzzzzz" });

    expect(result.videos).toEqual([]);
    expect(result.has_more).toBe(false);
  });

  it("follows Aparat's cursor for page 2", async () => {
    fetchMock
      .mockResolvedValueOnce(jsonResponse(searchFixture))
      .mockResolvedValueOnce(jsonResponse(searchPage2Fixture));

    const result = await searchVideos({ query: "نمونه", page: 2 });

    expect(fetchMock).toHaveBeenCalledTimes(2);
    const secondCall = new URL(String(fetchMock.mock.calls[1]?.[0]));
    expect(secondCall.searchParams.get("nextq")).toBe("REDACTED");
    expect(secondCall.searchParams.get("isnextpage")).toBe("true");

    expect(result.page).toBe(2);
    expect(result.videos.map((video) => video.id)).toEqual(["1003", "1004"]);
    expect(result.has_more).toBe(false);
  });

  it("returns an empty page when the cursor runs out", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(searchPage2Fixture));

    const result = await searchVideos({ query: "نمونه", page: 2 });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(result.page).toBe(2);
    expect(result.videos).toEqual([]);
    expect(result.has_more).toBe(false);
  });

  it("rejects an empty query and an out-of-range page", async () => {
    await expect(searchVideos({ query: "  " })).rejects.toMatchObject({
      code: "invalid_input",
    });
    await expect(searchVideos({ query: "نمونه", page: 21 })).rejects.toMatchObject({
      code: "invalid_input",
    });
  });

  it("caches a GET for 60 seconds", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-13T00:00:00.000Z"));
    fetchMock.mockImplementation(() => Promise.resolve(jsonResponse(searchFixture)));

    const first = await searchVideos({ query: "نمونه" });
    const second = await searchVideos({ query: "نمونه" });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(second.retrieved_at).toBe(first.retrieved_at);

    vi.advanceTimersByTime(CACHE_TTL_MS + 1);
    await searchVideos({ query: "نمونه" });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});

describe("aparat_get_video", () => {
  it("maps a live-shaped video response from a URL", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(videoFixture));

    const video = await getVideo("https://www.aparat.com/v/aaa11/sample-slug/");

    expect(String(fetchMock.mock.calls[0]?.[0])).toBe(`${VIDEO_ENDPOINT}/aaa11`);
    expect(video).toMatchObject({
      id: "1001",
      hash: "aaa11",
      title: "ویدیوی نمونه اول",
      description: "توضیح نمونه برای تست.",
      duration_seconds: 95,
      views: 1200,
      likes: 12,
      published_at: "2026-11-23T17:20:53+03:30",
      published_label: "2 هفته پیش",
      category: "فناوری و رایانه",
      official: false,
      page_url: "https://www.aparat.com/v/aaa11",
      embed_url: "https://www.aparat.com/video/video/embed/videohash/aaa11/vt/frame",
      thumbnail_url: "https://static.cdn.asset.aparat.com/avt/1001.jpg",
      source: `${VIDEO_ENDPOINT}/aaa11`,
    });
    expect(video.owner).toEqual({
      username: "sample_user",
      name: "Sample Channel",
      url: "https://www.aparat.com/sample_user",
    });
    expect(video.tags).toEqual(["نمونه", "تست"]);
    expect(video.video_url).toBe(
      "https://cdn.example/aparat-video/1001-720p.apt?wmsAuthSign=REDACTED",
    );
    expect(Number.isNaN(Date.parse(video.retrieved_at))).toBe(false);
  });

  it("turns a 404 into an actionable not-found error", async () => {
    fetchMock.mockResolvedValue(new Response("", { status: 404 }));

    await expect(getVideo("zzzzz")).rejects.toMatchObject({
      code: "not_found",
      status: 404,
    });
    await expect(getVideo("zzzzz")).rejects.toThrow(/Check the video hash/);
  });

  it("retries a 429 twice with backoff, then succeeds", async () => {
    vi.useFakeTimers();
    fetchMock
      .mockResolvedValueOnce(new Response("", { status: 429 }))
      .mockResolvedValueOnce(new Response("", { status: 429 }))
      .mockResolvedValueOnce(jsonResponse(videoFixture));

    const pending = getVideo("aaa11");
    await vi.advanceTimersByTimeAsync(5_000);
    const video = await pending;

    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(video.id).toBe("1001");
  });

  it("reports a rate-limit error after exhausting retries", async () => {
    vi.useFakeTimers();
    fetchMock.mockResolvedValue(new Response("", { status: 429 }));

    const assertion = expect(getVideo("aaa11")).rejects.toMatchObject({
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

    await expect(getVideo("aaa11")).rejects.toMatchObject({ code: "invalid_response" });
    await expect(getVideo("aaa11")).rejects.toThrow(/non-JSON response/);
  });

  it("reports a response with the wrong shape", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse({ video: "not an object" }));

    await expect(getVideo("aaa11")).rejects.toMatchObject({ code: "invalid_response" });
  });
});

describe("aparat_list_user_videos", () => {
  it("maps a live-shaped channel response and normalizes the username", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(userVideosFixture));

    const result = await listUserVideos({ username: "@sample_user/" });

    expect(String(fetchMock.mock.calls[0]?.[0])).toBe(`${USER_VIDEOS_ENDPOINT}/sample_user`);
    expect(result.username).toBe("sample_user");
    expect(result.page).toBe(1);
    expect(result.has_more).toBe(true);
    expect(result.videos.map((video) => video.id)).toEqual(["1003", "1004"]);
    expect(result.videos[0]?.title).toBe("ویدیوی نمونه سوم");
    expect(result.source).toBe(`${USER_VIDEOS_ENDPOINT}/sample_user`);
  });

  it("turns an unknown username into a 404", async () => {
    fetchMock.mockResolvedValue(new Response("", { status: 404 }));

    await expect(listUserVideos({ username: "no_such_user" })).rejects.toMatchObject({
      code: "not_found",
    });
  });
});

describe("aparat_get_comments", () => {
  it("maps public comments with authors and counts", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(commentsFixture));

    const result = await getComments({ video: "https://www.aparat.com/v/aaa11" });

    expect(String(fetchMock.mock.calls[0]?.[0])).toBe(`${COMMENTS_ENDPOINT}/aaa11`);
    expect(result.video_hash).toBe("aaa11");
    expect(result.has_more).toBe(true);
    expect(result.comments).toHaveLength(2);

    expect(result.comments[0]).toMatchObject({
      id: "5001",
      body: "نظر نمونه اول",
      author_username: "sample_viewer",
      author_name: "Sample Viewer",
      published_at: "2026-11-12T20:01:08+03:30",
      published_label: "1 ماه پیش",
      likes: 5,
      replies: 1,
      pinned: true,
    });
    expect(result.comments[1]?.author_username).toBe("second_viewer");
    expect(result.comments[1]?.pinned).toBe(false);
  });

  it("returns an empty list when a video has no comments", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse({ data: [], meta: { body_char_limit: 600 } }));

    const result = await getComments({ video: "aaa11" });

    expect(result.comments).toEqual([]);
    expect(result.has_more).toBe(false);
  });

  it("follows the comments cursor for page 2", async () => {
    fetchMock
      .mockResolvedValueOnce(jsonResponse(commentsFixture))
      .mockResolvedValueOnce(jsonResponse({ data: [], meta: { body_char_limit: 600 } }));

    const result = await getComments({ video: "aaa11", page: 2 });

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(result.page).toBe(2);
    expect(result.comments).toEqual([]);
    expect(result.has_more).toBe(false);
  });
});
