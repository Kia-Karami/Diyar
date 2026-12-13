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
import { MockSheypoorAdapter, RealSheypoorAdapter } from "../src/adapters.js";
import { authFilePath, browserProfileDir, SessionStore } from "../src/auth.js";
import { SheypoorError } from "../src/client.js";
import {
  handleSheypoorCreateListing,
  handleSheypoorListMyListings,
  handleSheypoorLoginStatus,
  handleSheypoorPreviewListing,
} from "../src/tools.js";

const baseInput: PreviewListingInput = {
  title: "آپارتمان ۸۰ متری دو خواب در ونک",
  description: "نورگیر، بازسازی شده، نزدیک مترو",
  category: "real-estate",
  city: "tehran",
  price: 12_000_000_000,
};

const fetchMock = vi.fn();
let home: string;

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function parse(result: { content: Array<{ text: string }> }): Record<string, unknown> {
  return JSON.parse(result.content[0]?.text ?? "{}") as Record<string, unknown>;
}

function writeRealSession(): SessionStore {
  const store = new SessionStore();
  store.save(
    { user_logged_in: "1", sheypoor_auth: "access-token-value" },
    {
      userInfo: JSON.stringify({
        userId: "abcdef123456",
        userPhone: "09123456789",
        isIdentityVerified: true,
      }),
      expiresAt: "2027-01-01T00:00:00.000Z",
    },
  );
  return store;
}

beforeEach(() => {
  home = mkdtempSync(join(tmpdir(), "sheypoor-actions-"));
  vi.stubEnv("SHEYPOOR_MCP_HOME", home);
  vi.stubEnv("SHEYPOOR_BACKEND", "mock");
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

    vi.stubEnv("SHEYPOOR_BACKEND", "something-else");
    await expect(login()).rejects.toThrow(/Unknown SHEYPOOR_BACKEND/i);
  });
});

describe("login, status and logout", () => {
  it("simulates login state in the mock backend", async () => {
    const before = await handleSheypoorLoginStatus();
    expect(parse(before).logged_in).toBe(false);
    expect(parse(before).message).toMatch(/sheypoor_login/i);

    const loggedIn = await login();
    expect(loggedIn.backend).toBe("mock");
    expect(loggedIn.logged_in).toBe(true);
    expect(loggedIn.simulated).toBe(true);

    const status = await loginStatus();
    expect(status.logged_in).toBe(true);
    expect(status.account).toEqual({ user_id_masked: "mock-user", simulated: true });

    const loggedOut = await logout();
    expect(loggedOut.logged_out).toBe(true);
    expect((await loginStatus()).logged_in).toBe(false);
  });

  it("returns a masked account and stores tokens with mode 0600 (real)", async () => {
    vi.stubEnv("SHEYPOOR_BACKEND", "real");
    writeRealSession();

    expect(statSync(authFilePath()).mode & 0o777).toBe(0o600);

    const status = await loginStatus();
    const serialized = JSON.stringify(status);
    expect(status.logged_in).toBe(true);
    expect(status.account).toMatchObject({
      user_id_masked: "ab****56",
      phone_masked: "******89",
      identity_verified: true,
    });
    expect(serialized).not.toContain("abcdef123456");
    expect(serialized).not.toContain("09123456789");
    expect(serialized).not.toContain("access-token-value");
    expect(serialized).toContain("****");
  });

  it("deletes the token file and browser profile on logout (real)", async () => {
    vi.stubEnv("SHEYPOOR_BACKEND", "real");
    writeRealSession();
    mkdirSync(browserProfileDir(), { recursive: true });

    expect(existsSync(authFilePath())).toBe(true);
    expect(existsSync(browserProfileDir())).toBe(true);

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
  it("normalizes a listing and returns a five-minute token", async () => {
    const result = await previewListing(baseInput);

    expect(result.backend).toBe("mock");
    expect(result.preview_token).toMatch(/^pv_[a-f0-9]+$/);
    expect(Date.parse(result.expires_at) - Date.parse(result.retrieved_at)).toBe(5 * 60_000);
    expect(result.preview).toMatchObject({
      title: baseInput.title,
      category: "real-estate",
      category_id: "43603",
      pricing: "sale",
      price_toman: 12_000_000_000,
      city: { id: "301", name: "تهران", slug: "tehran" },
    });
    expect(result.warnings.join(" ")).toMatch(/MOCK backend/i);
    expect(result.note).toMatch(/nothing is posted/i);
  });

  it("treats an omitted price as negotiable", async () => {
    const result = await previewListing({ ...baseInput, price: undefined });

    expect(result.preview.pricing).toBe("negotiable");
    expect(result.preview.price_toman).toBeNull();
    expect(result.warnings.join(" ")).toMatch(/negotiable/i);
  });

  it("rejects invalid previews without a network call", async () => {
    await expect(previewListing({ ...baseInput, city: "atlantis" })).rejects.toThrow(
      /call sheypoor_list_cities/i,
    );
    await expect(previewListing({ ...baseInput, title: "   " })).rejects.toThrow(
      /title is required/i,
    );
    await expect(previewListing({ ...baseInput, title: "x".repeat(81) })).rejects.toThrow(
      /at most 80/i,
    );
    await expect(previewListing({ ...baseInput, description: "" })).rejects.toThrow(
      /description is required/i,
    );
    await expect(previewListing({ ...baseInput, price: -1 })).rejects.toThrow(/price must be/i);
    await expect(previewListing({ ...baseInput, price: 1.5 })).rejects.toThrow(/whole number/i);
    await expect(previewListing({ ...baseInput, category: "دسته-نامعلوم" })).rejects.toThrow(
      /Unknown category/i,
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
    const result = await handleSheypoorPreviewListing(baseInput);
    expect(result.isError).toBeUndefined();
    const body = parse(result);
    expect(body.preview_token).toBeTypeOf("string");
    expect(body.preview).toMatchObject({ category: "real-estate" });
  });
});

describe("listing creation", () => {
  it("refuses to create without a signed-in session", async () => {
    const preview = await previewListing(baseInput);
    await expect(
      createListing({ preview_token: preview.preview_token, confirm: true }),
    ).rejects.toThrow(/sheypoor_login/i);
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

    const viaTool = await handleSheypoorListMyListings();
    expect(parse(viaTool).count).toBe(1);
  });

  it("rejects confirmation mismatch", async () => {
    const preview = await previewListing(baseInput);
    await expect(
      createListing({ preview_token: preview.preview_token, confirm: false }),
    ).rejects.toThrow(/confirm: true/i);

    const viaTool = await handleSheypoorCreateListing({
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
    vi.stubEnv("SHEYPOOR_BACKEND", "real");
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
    expect(error).toBeInstanceOf(SheypoorError);
    expect((error as Error).message).toMatch(/do not retry/i);
    expect((error as Error).message).toMatch(/may or may not/i);
  });
});

describe("experimental real adapter", () => {
  function adapterWithSession(): RealSheypoorAdapter {
    vi.stubEnv("SHEYPOOR_BACKEND", "real");
    const store = writeRealSession();
    return new RealSheypoorAdapter(store, fetchMock as unknown as typeof fetch);
  }

  it("posts once with the session cookie and no retry on 5xx", async () => {
    const adapter = adapterWithSession();
    const listing = normalizeListing(baseInput).listing;

    fetchMock.mockResolvedValueOnce(jsonResponse({ success: true, data: { id: "REALPOST1" } }));
    const posted = await adapter.postListing(listing);
    expect(posted.token).toBe("REALPOST1");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("https://www.sheypoor.com/api/v10.0.0/listings");
    expect(init.method).toBe("POST");
    expect(new Headers(init.headers).get("cookie")).toContain("user_logged_in=1");
    const body = JSON.parse(String(init.body)) as {
      category: number;
      city: number;
      price: number;
      negotiable: boolean;
    };
    expect(body.category).toBe(43603);
    expect(body.city).toBe(301);
    expect(body.price).toBe(12_000_000_000);
    expect(body.negotiable).toBe(false);

    fetchMock.mockReset();
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 503 }));
    const error = await adapter.postListing(listing).catch((caught: unknown) => caught);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(error).toMatchObject({ maybePosted: true });
    expect((error as Error).message).toMatch(/do not retry/i);
  });

  it("tells the agent to run sheypoor_login on 401", async () => {
    const adapter = adapterWithSession();
    const listing = normalizeListing(baseInput).listing;

    fetchMock.mockResolvedValueOnce(new Response(null, { status: 401 }));
    await expect(adapter.postListing(listing)).rejects.toThrow(/sheypoor_login/i);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("does not claim success when the response has no listing id", async () => {
    const adapter = adapterWithSession();
    const listing = normalizeListing(baseInput).listing;

    fetchMock.mockResolvedValueOnce(jsonResponse({ success: true, data: {} }));
    const error = await adapter.postListing(listing).catch((caught: unknown) => caught);
    expect(error).toMatchObject({ maybePosted: true });
    expect((error as Error).message).toMatch(/could not find a listing id/i);
  });

  it("lists my listings with the app's request shape and scrubs text", async () => {
    const adapter = adapterWithSession();

    fetchMock.mockResolvedValueOnce(
      jsonResponse({
        success: true,
        data: [
          {
            id: "ABC123",
            attributes: {
              title: "آگهی من ۰۹۱۲۳۴۵۶۷۸۹",
              price: [{ amount: "۱۰۰,۰۰۰,۰۰۰" }],
              status: "فعال",
            },
          },
        ],
      }),
    );

    const items = await adapter.listMyListings(20);
    expect(items).toHaveLength(1);
    expect(items[0]?.token).toBe("ABC123");
    expect(items[0]?.title).not.toContain("۰۹۱۲۳۴۵۶۷۸۹");
    expect(items[0]?.title).toContain("[contact removed]");
    expect(items[0]?.untrusted).toBe(true);

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toContain("https://www.sheypoor.com/api/v10.0.0/user/listings/active");
    expect(url).toContain("page%5Bnumber%5D=1");
    expect(init.method).toBe("GET");
    expect(new Headers(init.headers).get("cookie")).toContain("user_logged_in=1");
  });
});

describe("mock adapter", () => {
  it("requires a mock login", async () => {
    const adapter = new MockSheypoorAdapter();
    await expect(adapter.postListing(normalizeListing(baseInput).listing)).rejects.toThrow(
      /sheypoor_login/i,
    );
    await expect(adapter.listMyListings(20)).rejects.toThrow(/sheypoor_login/i);
  });

  it("keeps each simulated post and lists newest first", async () => {
    const adapter = new MockSheypoorAdapter();
    const { mockLogin } = await import("../src/adapters.js");
    mockLogin();

    const first = await adapter.postListing(normalizeListing(baseInput).listing);
    const second = await adapter.postListing(
      normalizeListing({ ...baseInput, title: "آگهی دوم" }).listing,
    );
    const items = await adapter.listMyListings(20);
    expect(items.map((item) => item.token)).toEqual([second.token, first.token]);
  });
});
