import { chmodSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";

/**
 * Session storage for the real Divar backend.
 *
 * Divar's web app uses SuperTokens with httpOnly cookies. The browser login
 * captures the cookie jar after the user signs in and stores it at
 * ~/.diyar/divar/auth.json with mode 0600. Nothing in this file ever returns
 * the raw cookie values to a tool; callers get a masked account and metadata.
 */

export const DIVAR_COOKIES = ["sAccessToken", "sRefreshToken", "sFrontToken"] as const;

export interface MaskedAccount {
  id_masked: string;
  source: "front_token";
}

export interface DivarSession {
  version: 1;
  cookies: Record<string, string>;
  account: MaskedAccount | null;
  saved_at: string;
  expires_at: string | null;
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

/** Base directory for the Divar session and browser profile. */
export function divarHomeDir(): string {
  return process.env.DIVAR_MCP_HOME ?? join(homedir(), ".diyar", "divar");
}

export function authFilePath(): string {
  return join(divarHomeDir(), "auth.json");
}

export function browserProfileDir(): string {
  return join(divarHomeDir(), "browser");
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

function decodeBase64Json(value: string): unknown {
  const normalized = value.replace(/-/g, "+").replace(/_/g, "/");
  const padded = normalized + "=".repeat((4 - (normalized.length % 4)) % 4);
  try {
    return JSON.parse(Buffer.from(padded, "base64").toString("utf8")) as unknown;
  } catch {
    return undefined;
  }
}

function decodeJwtPayload(token: string): Record<string, unknown> | undefined {
  const parts = token.split(".");
  if (parts.length < 2) {
    return undefined;
  }
  const payload = decodeBase64Json(parts[1] ?? "");
  return isObject(payload) ? payload : undefined;
}

/** Mask an account id so a tool result never carries the full value. */
export function maskIdentifier(value: string): string {
  const trimmed = value.trim();
  if (trimmed.length === 0) {
    return "****";
  }
  if (trimmed.length <= 4) {
    return "****";
  }
  return `${trimmed.slice(0, 2)}****${trimmed.slice(-2)}`;
}

/**
 * The SuperTokens front token is base64 JSON. It carries the user id under
 * `up.uid` (and a role list under `up["st-role"]`). This is the only account
 * identifier available without making another API call.
 */
function accountFromCookies(cookies: Record<string, string>): MaskedAccount | null {
  const candidates: string[] = [];
  const front = cookies.sFrontToken;
  if (front !== undefined) {
    candidates.push(front);
    const parts = front.split(".");
    if (parts.length > 1) {
      candidates.push(parts[1] ?? "");
    }
  }

  for (const candidate of candidates) {
    const decoded = decodeBase64Json(candidate);
    if (!isObject(decoded)) {
      continue;
    }
    const up = isObject(decoded.up) ? decoded.up : undefined;
    const uid = asString(up?.uid) ?? asString(decoded.uid) ?? asString(up?.sub);
    if (uid !== undefined) {
      return { id_masked: maskIdentifier(uid), source: "front_token" };
    }
  }

  const access = cookies.sAccessToken;
  if (access !== undefined) {
    const payload = decodeJwtPayload(access);
    const uid = asString(payload?.uid) ?? asString(payload?.sub);
    if (uid !== undefined) {
      return { id_masked: maskIdentifier(uid), source: "front_token" };
    }
  }

  return null;
}

function expiresAtFromCookies(cookies: Record<string, string>): string | null {
  const access = cookies.sAccessToken;
  if (access === undefined) {
    return null;
  }
  const payload = decodeJwtPayload(access);
  const exp = payload?.exp;
  if (typeof exp !== "number" || !Number.isFinite(exp)) {
    return null;
  }
  return new Date(exp * 1000).toISOString();
}

/** Cookie header value for an authenticated request. */
export function cookieHeader(cookies: Record<string, string>): string {
  return Object.entries(cookies)
    .filter(([, value]) => value.length > 0)
    .map(([name, value]) => `${name}=${value}`)
    .join("; ");
}

/**
 * Read Set-Cookie headers from a response. Node 20 exposes `getSetCookie()`;
 * the fallback only sees one combined header, so it is best-effort.
 */
export function setCookiesFromResponse(response: Response): Record<string, string> {
  const headers = response.headers as Headers & { getSetCookie?: () => string[] };
  const raw = typeof headers.getSetCookie === "function" ? headers.getSetCookie() : [];
  const combined = response.headers.get("set-cookie");
  if (raw.length === 0 && combined !== null) {
    raw.push(combined);
  }

  const updates: Record<string, string> = {};
  for (const header of raw) {
    const first = header.split(";")[0] ?? "";
    const equals = first.indexOf("=");
    if (equals <= 0) {
      continue;
    }
    const name = first.slice(0, equals).trim();
    if (name.length === 0) {
      continue;
    }
    const rawValue = first.slice(equals + 1).trim();
    const value =
      rawValue.startsWith('"') && rawValue.endsWith('"') ? rawValue.slice(1, -1) : rawValue;
    const lower = header.toLowerCase();
    const deleted = /max-age=0(?:\D|$)/.test(lower) || lower.includes("expires=thu, 01 jan 1970");
    updates[name] = deleted ? "" : value;
  }
  return updates;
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
  out = out.replace(/(?<!\d)0\d{2,3}[\s-]?\d{3,4}[\s-]?\d{4}(?!\d)/g, "[phone redacted]");
  out = out.replace(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, "[email redacted]");
  return out;
}

/** All stored cookie values, used to scrub adapter errors. */
export function secretValues(session: DivarSession | undefined): string[] {
  if (session === undefined) {
    return [];
  }
  return Object.values(session.cookies).filter((value) => value.length >= 6);
}

export class SessionStore {
  constructor(private readonly file: string = authFilePath()) {}

  load(): DivarSession | undefined {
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
      asString(storedAccount?.id_masked) !== undefined
        ? { id_masked: storedAccount?.id_masked as string, source: "front_token" as const }
        : accountFromCookies(cookies);
    return {
      version: 1,
      cookies,
      account,
      saved_at: asString(parsed.saved_at) ?? new Date(0).toISOString(),
      expires_at: asString(parsed.expires_at) ?? expiresAtFromCookies(cookies),
      source: "browser",
    };
  }

  isLoggedIn(): boolean {
    const session = this.load();
    return session !== undefined && isSessionUsable(session);
  }

  /** Persist a cookie jar taken from a signed-in browser. */
  save(cookies: Record<string, string>): DivarSession {
    return this.persist(cookies);
  }

  /** Merge refreshed cookies into the stored session. */
  mergeCookies(updates: Record<string, string>): DivarSession | undefined {
    const current = this.load();
    if (current === undefined) {
      return undefined;
    }
    const merged: Record<string, string> = { ...current.cookies };
    for (const [name, value] of Object.entries(updates)) {
      if (value.length === 0) {
        delete merged[name];
      } else {
        merged[name] = value;
      }
    }
    if (Object.keys(merged).length === 0) {
      return undefined;
    }
    return this.persist(merged);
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
        cookies: Object.keys(session.cookies).filter((name) =>
          (DIVAR_COOKIES as readonly string[]).includes(name),
        ),
      },
    };
  }

  private persist(cookies: Record<string, string>): DivarSession {
    const clean = cleanCookies(cookies);
    const session: DivarSession = {
      version: 1,
      cookies: clean,
      account: accountFromCookies(clean),
      saved_at: new Date().toISOString(),
      expires_at: expiresAtFromCookies(clean),
      source: "browser",
    };

    mkdirSync(dirname(this.file), { recursive: true, mode: 0o700 });
    writeFileSync(this.file, `${JSON.stringify(session, null, 2)}\n`, { mode: 0o600 });
    chmodSync(this.file, 0o600);
    return session;
  }
}

function isSessionUsable(session: DivarSession): boolean {
  return (
    (session.cookies.sAccessToken?.length ?? 0) > 0 ||
    (session.cookies.sRefreshToken?.length ?? 0) > 0
  );
}

/** Delete the persistent browser profile used for login. */
export function clearBrowserProfile(): void {
  rmSync(browserProfileDir(), { recursive: true, force: true });
}
