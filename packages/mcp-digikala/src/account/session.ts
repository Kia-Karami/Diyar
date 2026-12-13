import { chmodSync, mkdirSync, readFileSync, unlinkSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";

/**
 * Session storage for the real Digikala backend.
 *
 * Digikala's web app authenticates with cookies on api.digikala.com (its HTTP
 * client uses `withCredentials: true`). We capture those cookies from the
 * browser after the user signs in and replay them on API calls. The file is
 * readable only by the current user (0600). Nothing here is ever logged.
 */

export const AUTH_FILE_MODE = 0o600;
export const HOME_DIR_MODE = 0o700;

export interface StoredCookie {
  name: string;
  value: string;
  domain: string;
  path: string;
  /** Unix seconds; null for a session cookie. */
  expires: number | null;
  http_only: boolean;
  secure: boolean;
  same_site: string | null;
}

export interface MaskedAccount {
  /** Masked display name, e.g. "A***". Never the raw name. */
  display_name: string | null;
  /** Masked phone, e.g. "0912****89". Never the raw number. */
  phone_masked: string | null;
  /** Masked email, e.g. "a***@example.com". */
  email_masked: string | null;
}

export interface DigikalaSession {
  version: 1;
  backend: "real";
  cookies: StoredCookie[];
  /** Only auth-looking keys, never the whole localStorage. */
  local_storage: Record<string, string>;
  account: MaskedAccount | null;
  obtained_at: string;
}

/** Default `~/.diyar/digikala`, overridable for tests and custom installs. */
export function digikalaHome(): string {
  const override = process.env.DIGIKALA_MCP_HOME?.trim();
  if (override !== undefined && override !== "") return override;
  return join(homedir(), ".diyar", "digikala");
}

export function authFile(home: string = digikalaHome()): string {
  return join(home, "auth.json");
}

export function browserProfileRoot(home: string = digikalaHome()): string {
  return join(home, "browser");
}

export class SessionStore {
  readonly home: string;
  readonly file: string;

  constructor(home: string = digikalaHome()) {
    this.home = home;
    this.file = authFile(home);
  }

  load(): DigikalaSession | null {
    let raw: string;
    try {
      raw = readFileSync(this.file, "utf8");
    } catch {
      return null;
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch {
      return null;
    }
    return sessionFrom(parsed);
  }

  save(session: DigikalaSession): void {
    const dir = dirname(this.file);
    mkdirSync(dir, { recursive: true, mode: HOME_DIR_MODE });
    try {
      chmodSync(dir, HOME_DIR_MODE);
    } catch {
      /* best effort on filesystems without POSIX modes */
    }
    writeFileSync(this.file, JSON.stringify(session, null, 2), { mode: AUTH_FILE_MODE });
    try {
      chmodSync(this.file, AUTH_FILE_MODE);
    } catch {
      /* best effort */
    }
  }

  clear(): void {
    try {
      unlinkSync(this.file);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    }
  }

  isLoggedIn(): boolean {
    return this.load() !== null;
  }

  account(): MaskedAccount | null {
    return this.load()?.account ?? null;
  }

  /** A bearer token captured from localStorage, when the app stored one there. */
  accessToken(): string | null {
    return accessTokenFrom(this.load()?.local_storage ?? {});
  }

  setAccount(account: MaskedAccount | null): void {
    const session = this.load();
    if (session === null) return;
    session.account = account;
    this.save(session);
  }

  /**
   * Builds a Cookie header for one API host. Domain matching mirrors a browser:
   * a cookie for `.digikala.com` is sent to `api.digikala.com`, while a
   * host-only `www.digikala.com` cookie is not.
   */
  cookieHeader(host = "api.digikala.com", path = "/"): string {
    const session = this.load();
    if (session === null) return "";

    const now = Math.floor(Date.now() / 1000);
    const parts: string[] = [];
    for (const cookie of session.cookies) {
      if (cookie.name === "") continue;
      if (cookie.expires !== null && cookie.expires > 0 && cookie.expires <= now) continue;
      if (!domainMatches(cookie.domain, host)) continue;
      if (!pathMatches(cookie.path, path)) continue;
      parts.push(`${cookie.name}=${cookie.value}`);
    }
    return parts.join("; ");
  }

  /**
   * Merges Set-Cookie headers from a refresh response. Returns true when the
   * stored cookies changed. Expired/deleted cookies are removed.
   */
  updateCookies(setCookieHeaders: string[], defaultDomain = "api.digikala.com"): boolean {
    if (setCookieHeaders.length === 0) return false;

    const session: DigikalaSession = this.load() ?? {
      version: 1,
      backend: "real",
      cookies: [],
      local_storage: {},
      account: null,
      obtained_at: new Date().toISOString(),
    };

    const now = Math.floor(Date.now() / 1000);
    let changed = false;

    for (const header of setCookieHeaders) {
      const cookie = parseSetCookie(header, defaultDomain);
      if (cookie === null) continue;

      const index = session.cookies.findIndex(
        (existing) =>
          existing.name === cookie.name &&
          existing.domain === cookie.domain &&
          existing.path === cookie.path,
      );

      const expired = cookie.expires !== null && cookie.expires > 0 && cookie.expires <= now;
      if (expired) {
        if (index !== -1) {
          session.cookies.splice(index, 1);
          changed = true;
        }
        continue;
      }

      if (index === -1) {
        session.cookies.push(cookie);
        changed = true;
      } else if (
        session.cookies[index]?.value !== cookie.value ||
        session.cookies[index]?.expires !== cookie.expires
      ) {
        session.cookies[index] = cookie;
        changed = true;
      }
    }

    if (changed) this.save(session);
    return changed;
  }
}

/** Extracts Set-Cookie values in Node versions with and without getSetCookie(). */
export function setCookieHeaders(response: Response): string[] {
  const headers = response.headers as Headers & { getSetCookie?: () => string[] };
  if (typeof headers.getSetCookie === "function") return headers.getSetCookie();
  const raw = response.headers.get("set-cookie");
  return raw === null || raw === "" ? [] : splitCombinedSetCookie(raw);
}

export function parseSetCookie(header: string, defaultDomain: string): StoredCookie | null {
  const parts = header.split(";");
  const first = parts.shift()?.trim() ?? "";
  const equals = first.indexOf("=");
  if (equals <= 0) return null;

  const name = first.slice(0, equals).trim();
  const value = first.slice(equals + 1).trim();
  if (name === "") return null;

  let domain = defaultDomain;
  let path = "/";
  let expires: number | null = null;
  let httpOnly = false;
  let secure = false;
  let sameSite: string | null = null;

  for (const part of parts) {
    const separator = part.indexOf("=");
    const key = (separator === -1 ? part : part.slice(0, separator)).trim().toLowerCase();
    const attribute = separator === -1 ? "" : part.slice(separator + 1).trim();

    switch (key) {
      case "domain":
        if (attribute !== "") domain = attribute;
        break;
      case "path":
        if (attribute !== "") path = attribute;
        break;
      case "expires": {
        const parsed = Date.parse(attribute);
        if (Number.isFinite(parsed)) expires = Math.floor(parsed / 1000);
        break;
      }
      case "max-age": {
        const seconds = Number(attribute);
        if (Number.isFinite(seconds)) expires = Math.floor(Date.now() / 1000) + seconds;
        break;
      }
      case "httponly":
        httpOnly = true;
        break;
      case "secure":
        secure = true;
        break;
      case "samesite":
        if (attribute !== "") sameSite = attribute;
        break;
      default:
        break;
    }
  }

  return {
    name,
    value,
    domain,
    path,
    expires,
    http_only: httpOnly,
    secure,
    same_site: sameSite,
  };
}

export function maskPhone(input: string): string {
  let digits = input.replace(/\D/g, "");
  if (digits.startsWith("98") && digits.length === 12) digits = `0${digits.slice(2)}`;
  if (digits.length < 7) return "***";
  return `${digits.slice(0, 4)}****${digits.slice(-2)}`;
}

export function maskName(input: string): string {
  const name = input.trim();
  if (name === "") return "***";
  return `${Array.from(name)[0] ?? "*"}***`;
}

export function maskEmail(input: string): string {
  const at = input.indexOf("@");
  if (at <= 0) return "***";
  const local = input.slice(0, at);
  return `${Array.from(local)[0] ?? "*"}***${input.slice(at)}`;
}

/** Converts raw profile fields to a masked account. Raw values never leave this function. */
export function maskAccount(input: {
  first_name?: string | null;
  last_name?: string | null;
  phone_number?: string | null;
  email?: string | null;
}): MaskedAccount {
  const first = input.first_name?.trim() ?? "";
  const last = input.last_name?.trim() ?? "";
  const name = [first, last]
    .filter((part) => part !== "")
    .join(" ")
    .trim();
  const phone = input.phone_number?.trim() ?? "";
  const email = input.email?.trim() ?? "";

  const phoneMasked = phone === "" ? null : maskPhone(phone);
  const emailMasked = email === "" ? null : maskEmail(email);
  const displayName = name !== "" ? maskName(name) : (phoneMasked ?? emailMasked);

  return {
    display_name: displayName,
    phone_masked: phoneMasked,
    email_masked: emailMasked,
  };
}

/**
 * Removes tokens, phone numbers, and cart identifiers from anything shown to
 * the agent or written to a log. API bodies are never echoed anyway; this is a
 * final guard for unexpected errors.
 */
export function redactErrorMessage(message: string): string {
  return message
    .replace(/\b(Bearer|Basic)\s+[A-Za-z0-9._~+/=-]+/gi, "$1 [redacted]")
    .replace(
      /(\b(?:access_token|refresh_token|token|authorization|api_key|key)=)[^&\s]+/gi,
      "$1[redacted]",
    )
    .replace(/\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\b/g, "[token redacted]")
    .replace(
      /\b(cart[ _-]?(?:item[ _-]?)?id|cartItemId)\s*[:=#]?\s*[A-Za-z0-9_-]+/gi,
      "$1=[redacted]",
    )
    .replace(/\b(cookie|set-cookie)\s*:\s*[^\n]+/gi, "$1: [redacted]")
    .replace(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi, "[email redacted]")
    .replace(/(?<!\d)(?:\+?98|0)?9\d{9}(?!\d)/g, "[phone redacted]")
    .replace(/\b[a-f0-9]{24,}\b/gi, "[secret redacted]");
}

function sessionFrom(value: unknown): DigikalaSession | null {
  const record = asRecord(value);
  if (record === null) return null;
  if (record.version !== 1) return null;
  if (!Array.isArray(record.cookies)) return null;

  const cookies: StoredCookie[] = [];
  for (const item of record.cookies) {
    const cookie = cookieFrom(item);
    if (cookie !== null) cookies.push(cookie);
  }
  const local = stringRecord(record.local_storage);
  if (cookies.length === 0 && accessTokenFrom(local) === null) return null;

  return {
    version: 1,
    backend: "real",
    cookies,
    local_storage: local,
    account: accountFrom(record.account),
    obtained_at:
      typeof record.obtained_at === "string" ? record.obtained_at : new Date().toISOString(),
  };
}

function cookieFrom(value: unknown): StoredCookie | null {
  const record = asRecord(value);
  if (record === null) return null;
  const name = asString(record.name);
  const cookieValue = asString(record.value);
  const domain = asString(record.domain);
  if (name === null || name === "" || cookieValue === null || domain === null) return null;

  return {
    name,
    value: cookieValue,
    domain,
    path: asString(record.path) ?? "/",
    expires:
      typeof record.expires === "number" && Number.isFinite(record.expires) ? record.expires : null,
    http_only: record.http_only === true,
    secure: record.secure === true,
    same_site: asString(record.same_site),
  };
}

function accountFrom(value: unknown): MaskedAccount | null {
  const record = asRecord(value);
  if (record === null) return null;
  return {
    display_name: asString(record.display_name),
    phone_masked: asString(record.phone_masked),
    email_masked: asString(record.email_masked),
  };
}

function stringRecord(value: unknown): Record<string, string> {
  const record = asRecord(value);
  if (record === null) return {};
  const result: Record<string, string> = {};
  for (const [key, item] of Object.entries(record)) {
    if (typeof item === "string") result[key] = item;
  }
  return result;
}

function accessTokenFrom(storage: Record<string, string>): string | null {
  for (const [key, value] of Object.entries(storage)) {
    if (/^(access[_-]?token|token)$/i.test(key) && value.trim() !== "") return value;
  }
  return null;
}

function domainMatches(cookieDomain: string, host: string): boolean {
  const domain = cookieDomain.toLowerCase().replace(/^\./, "");
  const target = host.toLowerCase();
  return target === domain || target.endsWith(`.${domain}`);
}

function pathMatches(cookiePath: string, requestPath: string): boolean {
  if (cookiePath === "" || cookiePath === "/") return true;
  return requestPath === cookiePath || requestPath.startsWith(`${cookiePath}/`);
}

/** Fallback parser for Node versions without Headers.getSetCookie(). */
function splitCombinedSetCookie(raw: string): string[] {
  const result: string[] = [];
  let current = "";
  for (const part of raw.split(",")) {
    if (/^\s*[^=;,\s]+=/.test(part) && current !== "") {
      result.push(current);
      current = part.trim();
    } else {
      current = current === "" ? part.trim() : `${current},${part}`;
    }
  }
  if (current !== "") result.push(current.trim());
  return result;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function asString(value: unknown): string | null {
  return typeof value === "string" ? value : null;
}
