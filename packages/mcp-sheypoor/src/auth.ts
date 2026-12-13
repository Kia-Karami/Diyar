import { chmodSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";

/**
 * Session storage for the real Sheypoor backend.
 *
 * Browser login captures the cookie jar after the user signs in and stores it
 * at ~/.diyar/sheypoor/auth.json with mode 0600. Sheypoor's web app marks a
 * signed-in browser with a `user_logged_in` (older: `user-logged-in`) cookie
 * equal to "1" and stores a small `X.userInfo` object with userId/userPhone.
 * This file stores the cookie jar and a masked account only; raw tokens and
 * phone numbers are never returned to a tool or written in plain account form.
 */

const LOGIN_COOKIE_NAMES = ["user_logged_in", "user-logged-in"] as const;

export interface MaskedAccount {
  user_id_masked: string | null;
  phone_masked: string | null;
  identity_verified: boolean | null;
}

export interface SheypoorSession {
  version: 1;
  cookies: Record<string, string>;
  account: MaskedAccount | null;
  saved_at: string;
  expires_at: string | null;
  /** Which signal proved the session, without storing the token value. */
  signal: string | null;
  source: "browser";
}

export interface SessionStatus {
  logged_in: boolean;
  account: MaskedAccount | null;
  session: {
    saved_at: string;
    expires_at: string | null;
    cookies: string[];
  } | null;
}

export interface SaveOptions {
  /** Raw localStorage X.userInfo / X.authInfo value from the signed-in page. */
  userInfo?: string | null;
  /** Latest cookie expiry from the browser, as an ISO timestamp. */
  expiresAt?: string | null;
}

/** Base directory for the Sheypoor session and browser profile. */
export function sheypoorHomeDir(): string {
  return process.env.SHEYPOOR_MCP_HOME ?? join(homedir(), ".diyar", "sheypoor");
}

export function authFilePath(): string {
  return join(sheypoorHomeDir(), "auth.json");
}

export function browserProfileDir(): string {
  return join(sheypoorHomeDir(), "browser");
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function asString(value: unknown): string | undefined {
  return typeof value === "string" && value.length > 0 ? value : undefined;
}

function cleanCookies(input: Record<string, unknown>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [name, value] of Object.entries(input)) {
    if (typeof value === "string" && value.length > 0) {
      out[name] = value;
    }
  }
  return out;
}

/** Mask an identifier so a tool result never carries the full value. */
export function maskIdentifier(value: string): string {
  const trimmed = value.trim();
  if (trimmed.length <= 4) {
    return "****";
  }
  return `${trimmed.slice(0, 2)}****${trimmed.slice(-2)}`;
}

/** Keep only the last two digits of a phone number. */
export function maskPhone(value: string): string {
  const digits = value.replace(/[^\d۰-۹٠-٩]/g, "");
  if (digits.length < 4) {
    return "****";
  }
  return `******${digits.slice(-2)}`;
}

function parseJsonString(value: string | undefined): Record<string, unknown> | undefined {
  if (value === undefined) {
    return undefined;
  }
  let raw = value;
  try {
    raw = decodeURIComponent(value);
  } catch {
    // Cookie values are sometimes already decoded.
  }
  try {
    const parsed = JSON.parse(raw) as unknown;
    return isObject(parsed) ? parsed : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Read the signed-in account from Sheypoor's `X.userInfo` (or the legacy
 * `X.authInfo`) object. Only masked values are returned.
 */
export function accountFromUserInfo(raw: string | undefined): MaskedAccount | null {
  const info = parseJsonString(raw);
  if (info === undefined) {
    return null;
  }
  const userId = asString(info.userId) ?? asString(info.uid);
  const phone = asString(info.userPhone) ?? asString(info.phone);
  const identity = info.isIdentityVerified;
  if (userId === undefined && phone === undefined) {
    return null;
  }
  return {
    user_id_masked: userId === undefined ? null : maskIdentifier(userId),
    phone_masked: phone === undefined ? null : maskPhone(phone),
    identity_verified: typeof identity === "boolean" ? identity : null,
  };
}

function accountFromCookies(cookies: Record<string, string>): MaskedAccount | null {
  return (
    accountFromUserInfo(cookies["X.userInfo"]) ?? accountFromUserInfo(cookies["X.authInfo"]) ?? null
  );
}

function signalFromCookies(cookies: Record<string, string>): string | null {
  for (const name of LOGIN_COOKIE_NAMES) {
    if (cookies[name] === "1") {
      return name;
    }
  }
  return null;
}

/**
 * Whether a browser cookie jar plus optional localStorage `X.userInfo` looks
 * like a signed-in Sheypoor session.
 */
export function looksLoggedIn(cookies: Record<string, string>, userInfo?: string | null): boolean {
  if (signalFromCookies(cookies) !== null) {
    return true;
  }
  return accountFromUserInfo(userInfo ?? undefined) !== null;
}

/** Cookie header value for an authenticated request. */
export function cookieHeader(cookies: Record<string, string>): string {
  return Object.entries(cookies)
    .filter(([, value]) => value.length > 0)
    .map(([name, value]) => `${name}=${value}`)
    .join("; ");
}

/**
 * Remove tokens, bearer headers, phone numbers and e-mail addresses from text
 * that may be shown to the agent. Extra secrets (cookie values) are replaced
 * verbatim.
 */
export function redactSecrets(text: string, secrets: string[] = []): string {
  let out = text;
  for (const secret of secrets) {
    if (secret.length >= 6) {
      out = out.split(secret).join("[redacted]");
    }
  }
  out = out.replace(/Bearer\s+[A-Za-z0-9._~+/=-]+/gi, "Bearer [redacted]");
  out = out.replace(/eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}/g, "[redacted]");
  out = out.replace(/(?<!\d)(?:\+?98|0)?9\d{9}(?!\d)/g, "[phone redacted]");
  out = out.replace(/[۰-۹٠-٩]{10,}/g, "[phone redacted]");
  out = out.replace(/(?<!\d)0\d{2,3}[\s-]?\d{3,4}[\s-]?\d{4}(?!\d)/g, "[phone redacted]");
  out = out.replace(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, "[email redacted]");
  return out;
}

/** All stored cookie values, used to scrub adapter errors. */
export function secretValues(session: SheypoorSession | undefined): string[] {
  if (session === undefined) {
    return [];
  }
  return Object.values(session.cookies).filter((value) => value.length >= 6);
}

export class SessionStore {
  constructor(private readonly file: string = authFilePath()) {}

  load(): SheypoorSession | undefined {
    let parsed: unknown;
    try {
      parsed = JSON.parse(readFileSync(this.file, "utf8")) as unknown;
    } catch {
      return undefined;
    }
    if (!isObject(parsed) || !isObject(parsed.cookies)) {
      return undefined;
    }
    const cookies = cleanCookies(parsed.cookies);
    if (Object.keys(cookies).length === 0) {
      return undefined;
    }
    const storedAccount = isObject(parsed.account) ? parsed.account : undefined;
    const account =
      storedAccount !== undefined
        ? {
            user_id_masked: asString(storedAccount.user_id_masked) ?? null,
            phone_masked: asString(storedAccount.phone_masked) ?? null,
            identity_verified:
              typeof storedAccount.identity_verified === "boolean"
                ? storedAccount.identity_verified
                : null,
          }
        : accountFromCookies(cookies);
    return {
      version: 1,
      cookies,
      account,
      saved_at: asString(parsed.saved_at) ?? new Date(0).toISOString(),
      expires_at: asString(parsed.expires_at) ?? null,
      signal: asString(parsed.signal) ?? signalFromCookies(cookies),
      source: "browser",
    };
  }

  isLoggedIn(): boolean {
    const session = this.load();
    return session !== undefined && isSessionUsable(session);
  }

  /** Persist a cookie jar taken from a signed-in browser. */
  save(cookies: Record<string, string>, options: SaveOptions = {}): SheypoorSession {
    return this.persist(cookies, options);
  }

  clear(): void {
    rmSync(this.file, { force: true });
  }

  status(): SessionStatus {
    const session = this.load();
    if (session === undefined || !isSessionUsable(session)) {
      return { logged_in: false, account: null, session: null };
    }
    return {
      logged_in: true,
      account: session.account,
      session: {
        saved_at: session.saved_at,
        expires_at: session.expires_at,
        cookies: Object.keys(session.cookies),
      },
    };
  }

  private persist(cookies: Record<string, string>, options: SaveOptions): SheypoorSession {
    const clean = cleanCookies(cookies);
    const userAccount =
      accountFromUserInfo(options.userInfo ?? undefined) ?? accountFromCookies(clean);
    const session: SheypoorSession = {
      version: 1,
      cookies: clean,
      account: userAccount,
      saved_at: new Date().toISOString(),
      expires_at: options.expiresAt ?? null,
      signal: signalFromCookies(clean) ?? (userAccount === null ? null : "X.userInfo"),
      source: "browser",
    };

    mkdirSync(dirname(this.file), { recursive: true, mode: 0o700 });
    writeFileSync(this.file, `${JSON.stringify(session, null, 2)}\n`, { mode: 0o600 });
    chmodSync(this.file, 0o600);
    return session;
  }
}

function isSessionUsable(session: SheypoorSession): boolean {
  if (Object.keys(session.cookies).length === 0) {
    return false;
  }
  return signalFromCookies(session.cookies) !== null || session.account !== null;
}

/** Delete the persistent browser profile used for login. */
export function clearBrowserProfile(): void {
  rmSync(browserProfileDir(), { recursive: true, force: true });
}
