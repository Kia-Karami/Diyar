import { mkdtempSync, readFileSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { TAPSI_TOKEN_URL, TapsiClient } from "../src/tapsi/client.js";

function tempAuthFile(): string {
  return join(mkdtempSync(join(tmpdir(), "diyar-tapsi-")), "auth.json");
}

function jsonResponse(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", ...headers },
  });
}

function signedInClient(): { client: TapsiClient; file: string } {
  const file = tempAuthFile();
  const client = new TapsiClient({ authFile: file });
  client.adoptSession({
    cookies: [{ name: "token", value: "old-token", domain: ".tapsi.cab", path: "/" }],
    phoneMasked: "09123****456",
  });
  return { client, file };
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("TapsiClient auth storage", () => {
  it("writes the token file with mode 0600 and clears it on logout", () => {
    const { client, file } = signedInClient();
    expect(client.isLoggedIn()).toBe(true);
    expect(statSync(file).mode & 0o777).toBe(0o600);

    const stored = JSON.parse(readFileSync(file, "utf8")) as { cookies: unknown[] };
    expect(stored.cookies).toHaveLength(1);
    expect(client.whoami().phone_masked).toBe("09123****456");

    client.logout();
    expect(client.isLoggedIn()).toBe(false);
    expect(readFileSync(file, "utf8").trim()).toBe("{}");
    expect(statSync(file).mode & 0o777).toBe(0o600);
  });

  it("returns an actionable error without calling fetch when not signed in", async () => {
    const mock = vi.fn();
    vi.stubGlobal("fetch", mock);
    const client = new TapsiClient({ authFile: tempAuthFile() });

    await expect(client.call("GET", "/v2.3/ride/r1")).rejects.toThrow(/Not signed in/);
    expect(mock).not.toHaveBeenCalled();
  });
});

describe("TapsiClient HTTP behaviour", () => {
  it("refreshes once on 401, persists the rotated cookie and retries the call", async () => {
    const { client, file } = signedInClient();
    const mock = vi
      .fn()
      .mockResolvedValueOnce(
        jsonResponse({ result: "ERR", data: { code: "UNAUTHORIZED_ACCESS" } }, 401),
      )
      .mockResolvedValueOnce(
        jsonResponse({ ok: true }, 200, {
          "set-cookie": "token=new-token; Path=/; Domain=.tapsi.cab; HttpOnly",
        }),
      )
      .mockResolvedValueOnce(jsonResponse({ result: "OK", data: { ride: { id: "r1" } } }));
    vi.stubGlobal("fetch", mock);

    const data = await client.call<{ ride: { id: string } }>("GET", "/v2.3/ride/r1");

    expect(data.ride.id).toBe("r1");
    expect(mock).toHaveBeenCalledTimes(3);
    expect(String(mock.mock.calls[1]?.[0])).toBe(TAPSI_TOKEN_URL);
    const stored = JSON.parse(readFileSync(file, "utf8")) as {
      cookies: Array<{ name: string; value: string }>;
    };
    expect(stored.cookies.find((cookie) => cookie.name === "token")?.value).toBe("new-token");
  });

  it("retries a GET on 5xx", async () => {
    const { client } = signedInClient();
    const mock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse({ result: "ERR", data: { message: "boom" } }, 500))
      .mockResolvedValueOnce(jsonResponse({ result: "ERR", data: { message: "boom" } }, 500))
      .mockResolvedValueOnce(jsonResponse({ result: "OK", data: { ok: true } }));
    vi.stubGlobal("fetch", mock);

    const data = await client.call<{ ok: boolean }>("GET", "/v2.3/ride/r1");
    expect(data.ok).toBe(true);
    expect(mock).toHaveBeenCalledTimes(3);
  });

  it("does not retry an action on 5xx", async () => {
    const { client } = signedInClient();
    const mock = vi.fn(() => jsonResponse({ result: "ERR", data: { message: "boom" } }, 500));
    vi.stubGlobal("fetch", mock);

    await expect(
      client.call(
        "POST",
        "/v3/ride-request/STANDARD/request",
        {},
        {
          action: true,
          actionLabel: "Tapsi ride booking",
          retry: false,
        },
      ),
    ).rejects.toThrow(/Do NOT retry automatically/);
    expect(mock).toHaveBeenCalledTimes(1);
  });
});
