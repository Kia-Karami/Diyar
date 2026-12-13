import { existsSync, mkdirSync, mkdtempSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  createListing,
  getBackend,
  listMyListings,
  login,
  loginStatus,
  logout,
  normalizeListing,
  previewListing,
  resetActionState,
  type PreviewListingInput,
} from "../src/actions.js";
import { MockDivarAdapter, RealDivarAdapter } from "../src/adapters.js";
import { authFilePath, browserProfileDir, SessionStore } from "../src/auth.js";
import { DivarError } from "../src/client.js";
import {
  handleDivarCreateListing,
  handleDivarListMyListings,
  handleDivarLoginStatus,
  handleDivarPreviewListing,
} from "../src/tools.js";

const baseInput: PreviewListingInput = {
  title: "آپارتمان ۸۰ متری دو خواب در ونک",
  description: "نورگیر، بازسازی شده، نزدیک مترو",
  category: "apartment-rent",
  city: "tehran",
  deposit: 1_000_000_000,
  rent: 15_000_000,
};

const fetchMock = vi.fn();
let home: string;

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function cookieResponse(cookies: string[]): Response {
  return new Response(null, {
    status: 200,
    headers: [
      ["content-type", "application/json"],
      ...cookies.map((cookie) => ["set-cookie", cookie] as [string, string]),
    ],
  });
}

function parse(result: { content: Array<{ text: string }> }): Record<string, unknown> {
  return JSON.parse(result.content[0]?.text ?? "{}") as Record<string, unknown>;
}

function writeRealSession(): SessionStore {
  const front = Buffer.from(
    JSON.stringify({ uid: "abcdef123456", up: { uid: "abcdef123456" } }),
  ).toString("base64");
  const store = new SessionStore();
  store.save({
    sAccessToken: "access-token-value",
    sRefreshToken: "refresh-token-value",
    sFrontToken: front,
  });
  return store;
}

beforeEach(() => {
  home = mkdtempSync(join(tmpdir(), "divar-actions-"));
  vi.stubEnv("DIVAR_MCP_HOME", home);
  vi.stubEnv("DIVAR_BACKEND", "mock");
  vi.stubGlobal("fetch", fetchMock);
  fetchMock.mockReset();
  resetActionState();
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.useRealTimers();
  resetActionState();
  rmSync(home, { recursive: true, force: true });
});

describe("backend selection", () => {
  it("defaults to mock and rejects an unknown backend", async () => {
    expect(getBackend()).toBe("mock");

    vi.stubEnv("DIVAR_BACKEND", "something-else");
    await expect(login()).rejects.toThrow(/Unknown DIVAR_BACKEND/i);
  });
});

describe("login, status and logout", () => {
  it("simulates login state in the mock backend", async () => {
    const before = await handleDivarLoginStatus();
    expect(parse(before).logged_in).toBe(false);
    expect(parse(before).message).toMatch(/divar_login/i);

    const loggedIn = await login();
    expect(loggedIn.backend).toBe("mock");
    expect(loggedIn.logged_in).toBe(true);
    expect(loggedIn.simulated).toBe(true);

    const status = await loginStatus();
    expect(status.logged_in).toBe(true);
    expect(status.account).toEqual({ id_masked: "mock-user", simulated: true });

    const loggedOut = await logout();
    expect(loggedOut.logged_out).toBe(true);
    expect((await loginStatus()).logged_in).toBe(false);
  });

  it("returns a masked account and stores tokens with mode 0600 (real)", async () => {
    vi.stubEnv("DIVAR_BACKEND", "real");
    writeRealSession();

    expect(statSync(authFilePath()).mode & 0o777).toBe(0o600);

    const status = await loginStatus();
    const serialized = JSON.stringify(status);
    expect(status.logged_in).toBe(true);
    expect(status.account).toMatchObject({ source: "front_token" });
    expect(serialized).not.toContain("abcdef123456");
    expect(serialized).not.toContain("access-token-value");
    expect(serialized).toContain("****");
  });

  it("deletes the token file and browser profile on logout (real)", async () => {
    vi.stubEnv("DIVAR_BACKEND", "real");
    writeRealSession();
    mkdirSync(browserProfileDir(), { recursive: true });

    expect(existsSync(authFilePath())).toBe(true);
    expect(existsSync(browserProfileDir())).toBe(true);

    const result = await loginStatus();
    expect(result.message).toMatch(/signed in/i);

    const loggedOut = await logout();
    expect(loggedOut.logged_out).toBe(true);
    expect(existsSync(authFilePath())).toBe(false);
    expect(existsSync(browserProfileDir())).toBe(false);
    expect((await loginStatus()).logged_in).toBe(false);
  });

  it("does not touch the real token file when logging out of the mock backend", async () => {
    writeRealSession();
    await logout();
    expect(existsSync(authFilePath())).toBe(true);
  });
});

describe("listing preview", () => {
  it("normalizes a rental listing and returns a five-minute token", async () => {
    const result = await previewListing(baseInput);

    expect(result.backend).toBe("mock");
    expect(result.preview_token).toMatch(/^pv_[a-f0-9]+$/);
    expect(Date.parse(result.expires_at) - Date.parse(result.retrieved_at)).toBe(5 * 60_000);
    expect(result.preview).toMatchObject({
      title: baseInput.title,
      category: "apartment-rent",
      pricing: "rent",
      deposit_toman: 1_000_000_000,
      rent_toman: 15_000_000,
      price_toman: null,
      city: { id: "1", name: "تهران", slug: "tehran" },
    });
    expect(result.warnings.join(" ")).toMatch(/MOCK backend/i);
  });

  it("normalizes a sale listing and keeps image URLs", async () => {
    const result = await previewListing({
      ...baseInput,
      category: "apartment-sell",
      deposit: undefined,
      rent: undefined,
      price: 10_900_000_000,
      images: ["https://example.com/photo.jpg"],
    });

    expect(result.preview.pricing).toBe("sale");
    expect(result.preview.price_toman).toBe(10_900_000_000);
    expect(result.preview.deposit_toman).toBeNull();
    expect(result.preview.rent_toman).toBeNull();
    expect(result.preview.images).toEqual(["https://example.com/photo.jpg"]);
    expect(result.warnings.join(" ")).toMatch(/image/i);
  });

  it("rejects invalid previews without a network call", async () => {
    await expect(previewListing({ ...baseInput, city: "atlantis" })).rejects.toThrow(
      /call divar_list_cities/i,
    );
    await expect(
      previewListing({ ...baseInput, deposit: undefined, rent: undefined }),
    ).rejects.toThrow(/price.*deposit.*rent/i);
    await expect(previewListing({ ...baseInput, price: 10_000 })).rejects.toThrow(/not both/i);
    await expect(previewListing({ ...baseInput, deposit: -1 })).rejects.toThrow(/deposit must be/i);
    await expect(previewListing({ ...baseInput, images: ["javascript:alert(1)"] })).rejects.toThrow(
      /http\(s\)/i,
    );
    await expect(previewListing({ ...baseInput, title: "x".repeat(71) })).rejects.toThrow(
      /at most 70/i,
    );

    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("warns about contact details without stripping the user's text", async () => {
    const result = await previewListing({
      ...baseInput,
      description: "تماس: ۰۹۱۲۳۴۵۶۷۸۹",
    });
    expect(result.preview.description).toContain("۰۹۱۲۳۴۵۶۷۸۹");
    expect(result.warnings.join(" ")).toMatch(/phone number/i);
  });

  it("returns the preview through the tool envelope", async () => {
    const result = await handleDivarPreviewListing(baseInput);
    expect(result.isError).toBeUndefined();
    const body = parse(result);
    expect(body.preview_token).toBeTypeOf("string");
    expect(body.preview).toMatchObject({ category: "apartment-rent" });
  });
});

describe("listing creation", () => {
  it("refuses to create without a signed-in session", async () => {
    const preview = await previewListing(baseInput);
    await expect(
      createListing({ preview_token: preview.preview_token, confirm: true }),
    ).rejects.toThrow(/divar_login/i);
  });

  it("posts once, consumes the token, and lists the mock listing", async () => {
    await login();
    const preview = await previewListing(baseInput);

    const created = await createListing({
      preview_token: preview.preview_token,
      confirm: true,
    });
    expect(created.backend).toBe("mock");
    expect(created.listing.token).toMatch(/^MOCK[A-F0-9]+$/);
    expect(created.listing.status).toContain("simulated");

    const listed = await listMyListings();
    expect(listed.count).toBe(1);
    expect(listed.listings[0]?.token).toBe(created.listing.token);
    expect(listed.listings[0]?.untrusted).toBe(true);

    await expect(
      createListing({ preview_token: preview.preview_token, confirm: true }),
    ).rejects.toThrow(/unknown, expired or already used/i);

    const viaTool = await handleDivarListMyListings();
    expect(parse(viaTool).count).toBe(1);
  });

  it("rejects confirmation mismatch", async () => {
    const preview = await previewListing(baseInput);
    await expect(
      createListing({ preview_token: preview.preview_token, confirm: false }),
    ).rejects.toThrow(/confirm: true/i);

    const viaTool = await handleDivarCreateListing({
      preview_token: preview.preview_token,
      confirm: false,
    });
    expect(viaTool.isError).toBe(true);
    expect(viaTool.content[0]?.text).toMatch(/confirm: true/i);
  });

  it("rejects unknown and expired tokens", async () => {
    await expect(createListing({ preview_token: "pv_unknown", confirm: true })).rejects.toThrow(
      /unknown, expired or already used/i,
    );

    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-13T10:00:00Z"));
    const preview = await previewListing(baseInput);
    vi.advanceTimersByTime(5 * 60_000 + 1);
    await expect(
      createListing({ preview_token: preview.preview_token, confirm: true }),
    ).rejects.toThrow(/expired/i);
  });

  it("rejects a token created for a different backend", async () => {
    const preview = await previewListing(baseInput);
    vi.stubEnv("DIVAR_BACKEND", "real");
    await expect(
      createListing({ preview_token: preview.preview_token, confirm: true }),
    ).rejects.toThrow(/preview.*mock backend.*real backend/i);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("does not retry a failed post and says the listing may exist", async () => {
    await login();
    const preview = await previewListing(baseInput);

    const postListing = vi.fn().mockRejectedValue(new Error("network down"));
    const adapter = {
      name: "mock" as const,
      experimental: false,
      postListing,
      listMyListings: vi.fn(),
    };

    const error = await createListing(
      { preview_token: preview.preview_token, confirm: true },
      { adapter },
    ).catch((caught: unknown) => caught);

    expect(postListing).toHaveBeenCalledTimes(1);
    expect(error).toBeInstanceOf(DivarError);
    expect((error as Error).message).toMatch(/do not retry/i);
    expect((error as Error).message).toMatch(/may or may not/i);
  });
});

describe("experimental real adapter", () => {
  function adapterWithSession(): RealDivarAdapter {
    vi.stubEnv("DIVAR_BACKEND", "real");
    const store = writeRealSession();
    return new RealDivarAdapter(store, fetchMock as unknown as typeof fetch);
  }

  it("posts once with the session cookie and no retry on 5xx", async () => {
    const adapter = adapterWithSession();
    const listing = normalizeListing(baseInput).listing;

    fetchMock.mockResolvedValueOnce(jsonResponse({ post_token: "REALPOST1" }));
    const posted = await adapter.postListing(listing);
    expect(posted.token).toBe("REALPOST1");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("https://api.divar.ir/v8/submit-v2/simple-submit");
    expect(init.method).toBe("POST");
    expect(new Headers(init.headers).get("cookie")).toContain("sAccessToken=access-token-value");

    fetchMock.mockReset();
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 503 }));
    const error = await adapter.postListing(listing).catch((caught: unknown) => caught);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(error).toMatchObject({ maybePosted: true });
    expect((error as Error).message).toMatch(/do not retry/i);
  });

  it("refreshes once on 401 and persists the refreshed cookies", async () => {
    const adapter = adapterWithSession();
    const listing = normalizeListing(baseInput).listing;

    fetchMock
      .mockResolvedValueOnce(new Response(null, { status: 401 }))
      .mockResolvedValueOnce(
        cookieResponse(["sAccessToken=new-access; Path=/", "sRefreshToken=new-refresh; Path=/"]),
      )
      .mockResolvedValueOnce(jsonResponse({ post_token: "REFRESHED1" }));

    const posted = await adapter.postListing(listing);
    expect(posted.token).toBe("REFRESHED1");
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect((fetchMock.mock.calls[1] as [string, RequestInit])[0]).toBe(
      "https://api.divar.ir/v8/authenticate/session/refresh",
    );

    const session = new SessionStore().load();
    expect(session?.cookies.sAccessToken).toBe("new-access");
    expect(session?.cookies.sRefreshToken).toBe("new-refresh");
  });

  it("tells the agent to run divar_login when refresh fails", async () => {
    const adapter = adapterWithSession();
    const listing = normalizeListing(baseInput).listing;

    fetchMock
      .mockResolvedValueOnce(new Response(null, { status: 401 }))
      .mockResolvedValueOnce(new Response(null, { status: 401 }));

    await expect(adapter.postListing(listing)).rejects.toThrow(/divar_login/i);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("lists my listings with the app's request shape and scrubs text", async () => {
    const adapter = adapterWithSession();

    fetchMock.mockResolvedValueOnce(
      jsonResponse({
        widget_list: [
          {
            widget_type: "POST_ROW",
            data: {
              token: "ABC123",
              title: "آگهی من ۰۹۱۲۳۴۵۶۷۸۹",
              middle_description_text: "۱۰۰,۰۰۰,۰۰۰ تومان",
              bottom_description_text: "فعال",
            },
          },
        ],
      }),
    );

    const items = await adapter.listMyListings();
    expect(items).toHaveLength(1);
    expect(items[0]?.token).toBe("ABC123");
    expect(items[0]?.title).not.toContain("۰۹۱۲۳۴۵۶۷۸۹");
    expect(items[0]?.title).toContain("[contact removed]");
    expect(items[0]?.untrusted).toBe(true);

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("https://api.divar.ir/v8/my-posts/w/list");
    expect(init.method).toBe("POST");
    const body = JSON.parse(String(init.body)) as {
      specification: { tab_identifier: string };
      request_data: { business_type: string };
    };
    expect(body.specification.tab_identifier).toBe("");
    expect(body.request_data.business_type).toBe("PERSONAL");
    expect(new Headers(init.headers).get("x-api-version")).toBe("8129");
  });

  it("does not claim success when the response has no post token", async () => {
    const adapter = adapterWithSession();
    const listing = normalizeListing(baseInput).listing;

    fetchMock.mockResolvedValueOnce(jsonResponse({ widget_list: [], page: 1 }));
    const error = await adapter.postListing(listing).catch((caught: unknown) => caught);
    expect(error).toMatchObject({ maybePosted: true });
    expect((error as Error).message).toMatch(/could not find a post token/i);
  });
});

describe("mock adapter", () => {
  it("requires a mock login", async () => {
    const adapter = new MockDivarAdapter();
    await expect(adapter.postListing(normalizeListing(baseInput).listing)).rejects.toThrow(
      /divar_login/i,
    );
    await expect(adapter.listMyListings()).rejects.toThrow(/divar_login/i);
  });

  it("keeps each simulated post and lists newest first", async () => {
    const adapter = new MockDivarAdapter();
    const { mockLogin } = await import("../src/adapters.js");
    mockLogin();

    const first = await adapter.postListing(normalizeListing(baseInput).listing);
    const second = await adapter.postListing(
      normalizeListing({ ...baseInput, title: "آگهی دوم" }).listing,
    );
    const items = await adapter.listMyListings();
    expect(items.map((item) => item.token)).toEqual([second.token, first.token]);
  });
});
