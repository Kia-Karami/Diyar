import { mkdtempSync, readFileSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { BrowserContext } from "playwright-core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BrowserLogin } from "../src/account/browser-login.js";
import { SessionStore } from "../src/account/session.js";

interface FakeOptions {
  profile: unknown;
  pageClosed?: boolean;
}

function fakeContext(options: FakeOptions) {
  const page = {
    goto: vi.fn().mockResolvedValue(undefined),
    isClosed: () => options.pageClosed === true,
    evaluate: vi.fn().mockResolvedValue({
      accessToken: "local-secret",
    }),
  };
  const close = vi.fn().mockResolvedValue(undefined);
  const context = {
    pages: () => [page],
    newPage: vi.fn().mockResolvedValue(page),
    cookies: vi.fn().mockResolvedValue([
      {
        name: "access_token",
        value: "cookie-secret",
        domain: ".digikala.com",
        path: "/",
        expires: -1,
        httpOnly: true,
        secure: true,
        sameSite: "Lax",
      },
      {
        name: "tracker",
        value: "ignored",
        domain: ".example.com",
        path: "/",
        expires: -1,
        httpOnly: false,
        secure: false,
        sameSite: "Lax",
      },
    ]),
    request: {
      get: vi.fn().mockResolvedValue({
        status: () => 200,
        json: async () => options.profile,
      }),
    },
    close,
  };

  return {
    context: context as unknown as BrowserContext,
    close,
    page,
  };
}

let home: string;

beforeEach(() => {
  home = mkdtempSync(join(tmpdir(), "diyar-dk-login-"));
});

afterEach(() => {
  rmSync(home, { recursive: true, force: true });
});

describe("BrowserLogin", () => {
  it("captures cookies and a masked account once the profile endpoint returns a user", async () => {
    const fake = fakeContext({
      profile: {
        data: {
          id: 1,
          first_name: "Ali",
          last_name: "Rezaei",
          phone_number: "09123456789",
          email: "ali@example.com",
        },
      },
    });
    const store = new SessionStore(home);
    const login = new BrowserLogin(store, join(home, "browser"), {
      launch: async () => fake.context,
      pollMs: 1,
      timeoutMs: 2_000,
    });

    const state = await login.start(2_000);
    expect(state.state).toBe("done");
    expect(state.state === "done" ? state.account?.phone_masked : null).toBe("0912****89");
    expect(fake.page.goto).toHaveBeenCalledWith(
      "https://www.digikala.com/users/login/",
      expect.anything(),
    );
    expect(fake.close).toHaveBeenCalled();

    const loaded = store.load();
    expect(loaded?.cookies.map((cookie) => cookie.name)).toEqual(["access_token"]);
    expect(loaded?.cookies[0]?.value).toBe("cookie-secret");
    expect(loaded?.local_storage).toEqual({ accessToken: "local-secret" });
    expect(loaded?.account?.display_name).toBe("A***");

    const raw = readFileSync(join(home, "auth.json"), "utf8");
    expect(raw).not.toContain("09123456789");
    expect(raw).not.toContain("Rezaei");
    expect(statSync(join(home, "auth.json")).mode & 0o777).toBe(0o600);
  });

  it("fails cleanly when the sign-in window is closed before login", async () => {
    const fake = fakeContext({ profile: {}, pageClosed: true });
    const login = new BrowserLogin(new SessionStore(home), join(home, "browser"), {
      launch: async () => fake.context,
      pollMs: 1,
      timeoutMs: 2_000,
    });

    const state = await login.start(2_000);
    expect(state.state).toBe("failed");
    expect(state.state === "failed" ? state.error : "").toMatch(/closed before signing in/);
    expect(fake.close).toHaveBeenCalled();
    expect(new SessionStore(home).load()).toBeNull();
  });

  it("reports waiting while the user is still signing in", async () => {
    const fake = fakeContext({ profile: {} });
    const login = new BrowserLogin(new SessionStore(home), join(home, "browser"), {
      launch: async () => fake.context,
      pollMs: 50,
      timeoutMs: 5_000,
    });

    const state = await login.start(1);
    expect(state.state).toBe("waiting");
    await login.stop();
  });
});
