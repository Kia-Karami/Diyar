import { mkdtempSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  maskAccount,
  maskPhone,
  parseSetCookie,
  redactErrorMessage,
  SessionStore,
  setCookieHeaders,
  type DigikalaSession,
  type StoredCookie,
} from "../src/account/session.js";

function cookie(overrides: Partial<StoredCookie> = {}): StoredCookie {
  return {
    name: "access_token",
    value: "secret-token",
    domain: ".digikala.com",
    path: "/",
    expires: null,
    http_only: true,
    secure: true,
    same_site: "Lax",
    ...overrides,
  };
}

function session(cookies: StoredCookie[]): DigikalaSession {
  return {
    version: 1,
    backend: "real",
    cookies,
    local_storage: {},
    account: null,
    obtained_at: "2026-12-13T00:00:00.000Z",
  };
}

let home: string;

beforeEach(() => {
  home = mkdtempSync(join(tmpdir(), "diyar-dk-session-"));
});

afterEach(() => {
  rmSync(home, { recursive: true, force: true });
});

describe("SessionStore", () => {
  it("saves auth.json with mode 0600 and loads it back", () => {
    const store = new SessionStore(home);
    store.save(session([cookie()]));

    const file = join(home, "auth.json");
    expect(statSync(file).mode & 0o777).toBe(0o600);

    const loaded = store.load();
    expect(loaded?.cookies[0]?.value).toBe("secret-token");
    expect(store.isLoggedIn()).toBe(true);
  });

  it("returns null for a missing or malformed file", () => {
    const store = new SessionStore(home);
    expect(store.load()).toBeNull();

    writeFileSync(join(home, "auth.json"), "{not json");
    expect(store.load()).toBeNull();
  });

  it("clears the file and forgets the session", () => {
    const store = new SessionStore(home);
    store.save(session([cookie()]));
    store.clear();

    expect(store.load()).toBeNull();
    expect(store.isLoggedIn()).toBe(false);
  });

  it("sends only cookies that apply to the API host and are unexpired", () => {
    const store = new SessionStore(home);
    store.save(
      session([
        cookie(),
        cookie({ name: "host_only", domain: "www.digikala.com" }),
        cookie({ name: "expired", expires: 1 }),
        cookie({ name: "other_domain", domain: ".example.com" }),
      ]),
    );

    const header = store.cookieHeader("api.digikala.com", "/v1/cart/");
    expect(header).toContain("access_token=secret-token");
    expect(header).not.toContain("host_only");
    expect(header).not.toContain("expired");
    expect(header).not.toContain("other_domain");
  });

  it("merges refreshed cookies and removes deleted ones", () => {
    const store = new SessionStore(home);
    store.save(session([cookie({ value: "old" }), cookie({ name: "keep", value: "1" })]));

    const changed = store.updateCookies([
      "access_token=new; Path=/; Domain=.digikala.com; HttpOnly; Secure",
      "keep=; Path=/; Domain=.digikala.com; Max-Age=0",
    ]);

    expect(changed).toBe(true);
    const loaded = store.load();
    expect(loaded?.cookies.find((item) => item.name === "access_token")?.value).toBe("new");
    expect(loaded?.cookies.find((item) => item.name === "keep")).toBeUndefined();
  });

  it("keeps a localStorage-only session and exposes its access token", () => {
    const store = new SessionStore(home);
    store.save({
      ...session([]),
      local_storage: { accessToken: "local-token" },
    });

    expect(store.isLoggedIn()).toBe(true);
    expect(store.cookieHeader()).toBe("");
    expect(store.accessToken()).toBe("local-token");
  });
});

describe("Set-Cookie parsing", () => {
  it("parses attributes and computes Max-Age", () => {
    const parsed = parseSetCookie(
      "token=abc; Path=/v1; Domain=.digikala.com; Max-Age=60; HttpOnly; Secure; SameSite=Lax",
      "api.digikala.com",
    );

    expect(parsed?.name).toBe("token");
    expect(parsed?.value).toBe("abc");
    expect(parsed?.domain).toBe(".digikala.com");
    expect(parsed?.path).toBe("/v1");
    expect(parsed?.http_only).toBe(true);
    expect(parsed?.secure).toBe(true);
    expect(parsed?.same_site).toBe("Lax");
    expect(parsed?.expires).toBeGreaterThan(Math.floor(Date.now() / 1000));
  });

  it("reads one or more Set-Cookie headers from a Response", () => {
    const response = new Response("{}", {
      headers: [
        ["set-cookie", "a=1; Path=/"],
        ["set-cookie", "b=2; Path=/"],
      ],
    });

    expect(setCookieHeaders(response)).toHaveLength(2);
  });
});

describe("redaction and masking", () => {
  it("masks phone numbers and never stores raw profile fields", () => {
    expect(maskPhone("09123456789")).toBe("0912****89");
    expect(maskPhone("989123456789")).toBe("0912****89");

    const account = maskAccount({
      first_name: "Ali",
      last_name: "Rezaei",
      phone_number: "09123456789",
      email: "ali@example.com",
    });

    expect(account.display_name).toBe("A***");
    expect(account.phone_masked).toBe("0912****89");
    expect(account.email_masked).toBe("a***@example.com");
    expect(JSON.stringify(account)).not.toContain("09123456789");
    expect(JSON.stringify(account)).not.toContain("Ali");
  });

  it("redacts tokens, phones, and cart identifiers from errors", () => {
    const redacted = redactErrorMessage(
      "request failed Bearer abc.def token=abc123 phone 09123456789 cartItemId=secret-cart email ali@example.com",
    );

    expect(redacted).not.toContain("abc.def");
    expect(redacted).not.toContain("abc123");
    expect(redacted).not.toContain("09123456789");
    expect(redacted).not.toContain("secret-cart");
    expect(redacted).not.toContain("ali@example.com");
    expect(redacted).toContain("[redacted]");
  });
});
