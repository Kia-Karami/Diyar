import { mkdtempSync, readFileSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SnappfoodClient } from "../src/snappfood/client.js";

function tempAuthFile(): string {
  return join(mkdtempSync(join(tmpdir(), "diyar-snappfood-")), "auth.json");
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function signedInClient(): { client: SnappfoodClient; file: string } {
  const file = tempAuthFile();
  const client = new SnappfoodClient({ authFile: file });
  client.adoptSession({
    accessToken: "old-access-token",
    refreshToken: "old-refresh-token",
    phoneMasked: "09123****456",
  });
  return { client, file };
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("SnappfoodClient auth storage", () => {
  it("writes the token file with mode 0600 and clears it on logout", () => {
    const { client, file } = signedInClient();
    expect(client.isLoggedIn()).toBe(true);
    expect(statSync(file).mode & 0o777).toBe(0o600);

    const stored = JSON.parse(readFileSync(file, "utf8")) as {
      accessToken: string;
      refreshToken: string;
    };
    expect(stored.accessToken).toBe("old-access-token");
    expect(stored.refreshToken).toBe("old-refresh-token");
    expect(client.whoami()).toMatchObject({ loggedIn: true, phoneMasked: "09123****456" });

    client.logout();
    expect(client.isLoggedIn()).toBe(false);
    expect(readFileSync(file, "utf8").trim()).toBe("{}");
    expect(statSync(file).mode & 0o777).toBe(0o600);
  });

  it("returns an actionable error without calling fetch when not signed in", async () => {
    const mock = vi.fn();
    vi.stubGlobal("fetch", mock);
    const client = new SnappfoodClient({ authFile: tempAuthFile() });

    await expect(client.call("https://snappfood.ir/mobile/v2/basket/", {})).rejects.toThrow(
      /Not signed in.*snappfood_login/,
    );
    await expect(client.get("https://snappfood.ir/mobile/v4/user/user-addresses")).rejects.toThrow(
      /Not signed in/,
    );
    expect(mock).not.toHaveBeenCalled();
  });
});

describe("SnappfoodClient HTTP behaviour", () => {
  it("allows a public GET without a session", async () => {
    const mock = vi.fn().mockResolvedValueOnce(jsonResponse({ status: true, data: {} }));
    vi.stubGlobal("fetch", mock);
    const client = new SnappfoodClient({ authFile: tempAuthFile() });

    const body = await client.getPublic<{ status: boolean }>("https://snappfood.ir/search", {
      term: "pizza",
    });

    expect(body.status).toBe(true);
    expect(String(mock.mock.calls[0]?.[0])).toBe("https://snappfood.ir/search?term=pizza");
    const init = mock.mock.calls[0]?.[1] as RequestInit | undefined;
    expect((init?.headers as Record<string, string>).Authorization).toBeUndefined();
  });

  it("turns a 401 into a sign-in-again error without refreshing or retrying", async () => {
    const { client } = signedInClient();
    const mock = vi.fn().mockResolvedValueOnce(jsonResponse({ status: false }, 401));
    vi.stubGlobal("fetch", mock);

    await expect(client.get("https://snappfood.ir/mobile/v4/user/user-addresses")).rejects.toThrow(
      /not authorized.*snappfood_login/,
    );
    expect(mock).toHaveBeenCalledTimes(1);
  });

  it("retries a GET on 5xx twice, then succeeds", async () => {
    const { client } = signedInClient();
    const mock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse({ message: "boom" }, 500))
      .mockResolvedValueOnce(jsonResponse({ message: "boom" }, 429))
      .mockResolvedValueOnce(jsonResponse({ status: true, data: { ok: true } }));
    vi.stubGlobal("fetch", mock);

    const body = await client.get<{ data: { ok: boolean } }>("https://snappfood.ir/search");
    expect(body.data.ok).toBe(true);
    expect(mock).toHaveBeenCalledTimes(3);
  });

  it("does not retry an action on 5xx and warns that it may have succeeded", async () => {
    const { client } = signedInClient();
    const mock = vi.fn(() => jsonResponse({ message: "boom" }, 500));
    vi.stubGlobal("fetch", mock);

    await expect(
      client.call(
        "https://snappfood.ir/mobile/v1/order/new",
        { total: 100_000 },
        { action: true, actionLabel: "Snappfood order placement", retry: false },
      ),
    ).rejects.toThrow(/Do NOT retry automatically/);
    expect(mock).toHaveBeenCalledTimes(1);
  });

  it("does not retry an action on a network error", async () => {
    const { client } = signedInClient();
    const mock = vi.fn(() => Promise.reject(new Error("socket hang up")));
    vi.stubGlobal("fetch", mock);

    await expect(
      client.call("https://snappfood.ir/mobile/v2/basket/", {}, { action: true }),
    ).rejects.toThrow(/may have been accepted.*Do NOT retry automatically/);
    expect(mock).toHaveBeenCalledTimes(1);
  });

  it("surfaces a status:false body as an error and strips query strings from errors", async () => {
    const { client } = signedInClient();
    const mock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse({ status: false, error: { message: "cart is invalid" } }))
      .mockResolvedValueOnce(jsonResponse({ message: "boom" }, 500))
      .mockResolvedValueOnce(jsonResponse({ message: "boom" }, 500))
      .mockResolvedValueOnce(jsonResponse({ message: "boom" }, 500));
    vi.stubGlobal("fetch", mock);

    await expect(
      client.call("https://snappfood.ir/mobile/v2/basket/", {}, { action: true }),
    ).rejects.toThrow(/cart is invalid/);

    let message = "";
    try {
      await client.get("https://snappfood.ir/search?token=super-secret&term=pizza");
    } catch (error) {
      message = error instanceof Error ? error.message : String(error);
    }
    expect(message).toContain("https://snappfood.ir/search");
    expect(message).not.toContain("super-secret");
  });
});
