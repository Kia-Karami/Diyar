import { chmodSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";

/**
 * Session storage for the real Okala backend.
 *
 * The browser login captures the web app's own access token and refresh token
 * after the user signs in and stores them at ~/.diyar/okala/auth.json with mode
 * 0600. No tool ever returns a raw token. Login status exposes a masked account
 * id, the save time and the expiry time only.
 */

export interface OkalaSession {
  version: 1;
  token: string;
  refresh_token?: string;
  user_uuid?: string;
  session_id?: string;
  customer_id_masked?: string;
  saved_at: string;
  expires_at: string | null;
  source: "browser";
}

export interface SessionStatus {
  logged_in: boolean;
  account: { id_masked: string; simulated?: boolean } | null;
  session: { saved_at: string; expires_at: string | null } | null;
}

export const SESSION_VERSION = 1;

/** Base directory for the Okala session and browser profile. */
export function okalaHomeDir(): string {
  return process.env.OKALA_MCP_HOME ?? join(homedir(), ".diyar", "okala");
}

export function authFilePath(): string {
  return join(okalaHomeDir(), "auth.json");
}

export function browserProfileDir(): string {
  return join(okalaHomeDir(), "browser");
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function asString(value: unknown): string | undefined {
  return typeof value === "string" && value.length > 0 ? value : undefined;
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

function jwtPayload(token: string): Record<string, unknown> | undefined {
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
  if (trimmed.length <= 4) {
    return "****";
  }
  return `${trimmed.slice(0, 2)}****${trimmed.slice(-2)}`;
}

/** Best-effort account id from the access token; never returns the raw id. */
export function accountFromToken(token: string): string | null {
  const payload = jwtPayload(token);
  if (payload === undefined) {
    return null;
  }
  const up = isObject(payload.up) ? payload.up : undefined;
  const candidates = [
    payload.customer_id,
    payload.customerId,
    payload.user_id,
    payload.userId,
    payload.sub,
    payload.uid,
    up?.uid,
  ];
  for (const candidate of candidates) {
    const value =
      typeof candidate === "string"
        ? candidate
        : typeof candidate === "number"
          ? String(candidate)
          : undefined;
    if (value !== undefined && value.length > 0) {
      return maskIdentifier(value);
    }
  }
  return null;
}

/** Expiry from the access token, in ISO time. */
export function expiresAtFromToken(token: string): string | null {
  const payload = jwtPayload(token);
  const exp = payload?.exp;
  if (typeof exp !== "number" || !Number.isFinite(exp)) {
    return null;
  }
  return new Date(exp * 1000).toISOString();
}

/** All stored secrets, used to scrub adapter errors. */
export function secretValues(session: OkalaSession | undefined): string[] {
  if (session === undefined) {
    return [];
  }
  return [session.token, session.refresh_token, session.user_uuid, session.session_id].filter(
    (value): value is string => typeof value === "string" && value.length >= 6,
  );
}

/**
 * Remove tokens, bearer headers, phone numbers, e-mail addresses and anything
 * that looks like a saved address from text shown to the agent.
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
  // Address lines from the app are never useful to the model and may be personal data.
  out = out.replace(/(?:^|\n)\s*(?:آدرس|نشانی|address)\s*[:：].*$/gim, "\n[address redacted]");
  return out;
}

export class SessionStore {
  constructor(private readonly file: string = authFilePath()) {}

  load(): OkalaSession | undefined {
    let parsed: unknown;
    try {
      parsed = JSON.parse(readFileSync(this.file, "utf8")) as unknown;
    } catch {
      return undefined;
    }
    if (!isObject(parsed)) {
      return undefined;
    }
    const token = asString(parsed.token);
    if (token === undefined) {
      return undefined;
    }
    return {
      version: SESSION_VERSION,
      token,
      refresh_token: asString(parsed.refresh_token),
      user_uuid: asString(parsed.user_uuid),
      session_id: asString(parsed.session_id),
      customer_id_masked:
        asString(parsed.customer_id_masked) ?? accountFromToken(token) ?? undefined,
      saved_at: asString(parsed.saved_at) ?? new Date(0).toISOString(),
      expires_at: asString(parsed.expires_at) ?? expiresAtFromToken(token),
      source: "browser",
    };
  }

  isLoggedIn(): boolean {
    return this.load() !== undefined;
  }

  status(): SessionStatus {
    const session = this.load();
    if (session === undefined) {
      return { logged_in: false, account: null, session: null };
    }
    return {
      logged_in: true,
      account: { id_masked: session.customer_id_masked ?? "****" },
      session: { saved_at: session.saved_at, expires_at: session.expires_at },
    };
  }

  /** Persist tokens captured from a signed-in Okala browser session. */
  save(tokens: {
    token: string;
    refresh_token?: string | undefined;
    user_uuid?: string | undefined;
    session_id?: string | undefined;
  }): OkalaSession {
    const session: OkalaSession = {
      version: SESSION_VERSION,
      token: tokens.token,
      refresh_token: tokens.refresh_token,
      user_uuid: tokens.user_uuid,
      session_id: tokens.session_id,
      customer_id_masked: accountFromToken(tokens.token) ?? undefined,
      saved_at: new Date().toISOString(),
      expires_at: expiresAtFromToken(tokens.token),
      source: "browser",
    };
    this.persist(session);
    return session;
  }

  /** Replace tokens after a refresh, keeping the rest of the session metadata. */
  updateTokens(accessToken: string, refreshToken?: string): OkalaSession | undefined {
    const current = this.load();
    if (current === undefined) {
      return undefined;
    }
    const session: OkalaSession = {
      ...current,
      token: accessToken,
      refresh_token: refreshToken ?? current.refresh_token,
      customer_id_masked: accountFromToken(accessToken) ?? current.customer_id_masked,
      saved_at: new Date().toISOString(),
      expires_at: expiresAtFromToken(accessToken),
    };
    this.persist(session);
    return session;
  }

  clear(): void {
    rmSync(this.file, { force: true });
  }

  private persist(session: OkalaSession): void {
    mkdirSync(dirname(this.file), { recursive: true, mode: 0o700 });
    writeFileSync(this.file, `${JSON.stringify(session, null, 2)}\n`, { mode: 0o600 });
    chmodSync(this.file, 0o600);
  }
}

/** Delete the persistent browser profile used for login. */
export function clearBrowserProfile(): void {
  rmSync(browserProfileDir(), { recursive: true, force: true });
}
