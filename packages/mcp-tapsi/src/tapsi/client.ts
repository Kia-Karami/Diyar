import { chmodSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";

/**
 * HTTP client for the Tapsi web app's passenger API.
 *
 * The app talks to https://api.tapsi.cab/api and authenticates with cookies set
 * by Tapsi's own OIDC login page. This client replays the cookies captured by
 * BrowserLogin. Undocumented and experimental; see README.
 */

export const TAPSI_API_BASE = "https://api.tapsi.cab/api";
export const TAPSI_TOKEN_URL = "https://arapi.tapsi.cab/api/v2.1/user/sso/token";
export const TAPSI_APP_ORIGIN = "https://app.tapsi.cab";

const USER_AGENT = "diyar-mcp/tapsi (+https://github.com/Kia-Karami/Diyar)";
const X_AGENT = "v2.2|passenger|WEBAPP|9.4.1||";
const TIMEOUT_MS = 15_000;
const RETRY_DELAYS_MS = [250, 750];

export interface StoredCookie {
  name: string;
  value: string;
  domain: string;
  path: string;
  expires?: number;
  httpOnly?: boolean;
  secure?: boolean;
  sameSite?: string;
}

export interface StoredSession {
  version: 1;
  cookies: StoredCookie[];
  phoneMasked?: string;
  userId?: string;
  savedAt: string;
}

export interface AdoptSessionInput {
  cookies: StoredCookie[];
  phoneMasked?: string;
  userId?: string;
}

export interface ClientOptions {
  authFile?: string;
  baseUrl?: string;
}

export interface CallOptions {
  /**
   * Actions (booking, cancel) pass action: true. They are never retried on a
   * network error, timeout, 429 or 5xx because the request may have succeeded.
   */
  action?: boolean;
  actionLabel?: string;
  retry?: boolean;
}

export class TapsiApiError extends Error {
  readonly status?: number;
  readonly code?: string;
  readonly retryable: boolean;
  readonly mayHaveSucceeded: boolean;

  constructor(
    message: string,
    options: {
      status?: number;
      code?: string;
      retryable?: boolean;
      mayHaveSucceeded?: boolean;
    } = {},
  ) {
    super(message);
    this.name = "TapsiApiError";
    this.status = options.status;
    this.code = options.code;
    this.retryable = options.retryable ?? false;
    this.mayHaveSucceeded = options.mayHaveSucceeded ?? false;
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

export class TapsiClient {
  private session: StoredSession | undefined;
  private readonly authFile: string;
  private readonly baseUrl: string;

  constructor(options: ClientOptions = {}) {
    this.authFile = options.authFile ?? defaultAuthFile();
    this.baseUrl = options.baseUrl ?? TAPSI_API_BASE;
    this.session = loadSession(this.authFile);
  }

  isLoggedIn(): boolean {
    return this.cookieHeaderOrUndefined() !== undefined;
  }

  whoami(): { loggedIn: boolean; phone_masked?: string; since?: string } {
    const loggedIn = this.isLoggedIn();
    return {
      loggedIn,
      ...(this.session?.phoneMasked !== undefined && { phone_masked: this.session.phoneMasked }),
      ...(loggedIn && this.session?.savedAt !== undefined && { since: this.session.savedAt }),
    };
  }

  /** Stores cookies captured from a signed-in Tapsi web session. */
  adoptSession(input: AdoptSessionInput): void {
    const cookies = dedupeCookies(
      input.cookies.filter(
        (cookie) =>
          cookie.name !== "" && isUsableCookieValue(cookie.value) && isTapsiDomain(cookie.domain),
      ),
    );
    this.saveSession({
      version: 1,
      cookies,
      ...(input.phoneMasked !== undefined && { phoneMasked: input.phoneMasked }),
      ...(input.userId !== undefined && { userId: input.userId }),
      savedAt: new Date().toISOString(),
    });
  }

  logout(): void {
    this.session = undefined;
    mkdirSync(dirname(this.authFile), { recursive: true, mode: 0o700 });
    writeFileSync(this.authFile, "{}\n", { mode: 0o600 });
    chmodSync(this.authFile, 0o600);
  }

  /**
   * Authenticated call. A 401 triggers exactly one refresh attempt. GET calls
   * retry 429/5xx twice; actions never retry.
   */
  async call<T = unknown>(
    method: string,
    path: string,
    body?: unknown,
    options: CallOptions = {},
  ): Promise<T> {
    if (!this.isLoggedIn()) {
      throw new TapsiApiError(
        "Not signed in to Tapsi. Call tapsi_login to open Tapsi's own sign-in page.",
        { status: 401, code: "NOT_LOGGED_IN" },
      );
    }

    try {
      return await this.raw<T>(method, path, body, options);
    } catch (error) {
      if (error instanceof TapsiApiError && error.status === 401) {
        const refreshed = await this.refreshOnce();
        if (refreshed) {
          try {
            return await this.raw<T>(method, path, body, options);
          } catch (retryError) {
            if (retryError instanceof TapsiApiError && retryError.status === 401) {
              throw this.sessionExpiredError();
            }
            throw retryError;
          }
        }
        throw this.sessionExpiredError();
      }
      throw error;
    }
  }

  private sessionExpiredError(): TapsiApiError {
    return new TapsiApiError(
      "The Tapsi session expired and could not be refreshed. Call tapsi_login to sign in again.",
      { status: 401, code: "SESSION_EXPIRED" },
    );
  }

  private async raw<T>(
    method: string,
    path: string,
    body: unknown,
    options: CallOptions,
  ): Promise<T> {
    const action = options.action === true;
    const retry = options.retry ?? !action;
    const attempts = retry ? 3 : 1;
    const url = `${this.baseUrl}${path}`;
    const safePath = path.split("?")[0] ?? path;
    let lastError: TapsiApiError | undefined;

    for (let attempt = 0; attempt < attempts; attempt += 1) {
      try {
        const headers: Record<string, string> = {
          Accept: "application/json",
          "User-Agent": USER_AGENT,
          "x-agent": X_AGENT,
          Origin: TAPSI_APP_ORIGIN,
          Referer: `${TAPSI_APP_ORIGIN}/`,
          Cookie: this.cookieHeader(),
        };
        if (body !== undefined) headers["Content-Type"] = "application/json";

        const response = await fetch(url, {
          method,
          headers,
          body: body === undefined ? undefined : JSON.stringify(body),
          signal: AbortSignal.timeout(TIMEOUT_MS),
        });
        const raw = await response.text();
        const parsed = parseJson(raw);

        if (response.status === 401) {
          throw new TapsiApiError("Tapsi says this session is not authorized.", {
            status: 401,
            code: extractCode(parsed) ?? "UNAUTHORIZED",
          });
        }

        if (!response.ok) {
          const message = extractMessage(parsed) ?? `HTTP ${response.status}`;
          const code = extractCode(parsed);
          const retryable = response.status === 429 || response.status >= 500;
          const error = httpError(
            method,
            safePath,
            response.status,
            message,
            code,
            action,
            options.actionLabel,
          );
          if (retry && retryable && attempt < attempts - 1) {
            await sleep(RETRY_DELAYS_MS[attempt] ?? 1_000);
            lastError = error;
            continue;
          }
          throw error;
        }

        return unwrap(parsed, safePath) as T;
      } catch (error) {
        if (error instanceof TapsiApiError) throw error;

        const timedOut =
          error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError");
        const detail =
          error instanceof Error ? (error.message.split("\n")[0] ?? "") : String(error);
        const networkError = new TapsiApiError(
          action
            ? actionNetworkMessage(options.actionLabel)
            : `Could not reach Tapsi (${safePath})${timedOut ? " within 15 seconds" : ""}. Check your network and retry.${detail === "" ? "" : ` (${detail})`}`,
          {
            retryable: true,
            mayHaveSucceeded: action,
            code: timedOut ? "TIMEOUT" : "NETWORK_ERROR",
          },
        );

        if (retry && attempt < attempts - 1) {
          await sleep(RETRY_DELAYS_MS[attempt] ?? 1_000);
          lastError = networkError;
          continue;
        }
        throw networkError;
      }
    }

    throw lastError ?? new TapsiApiError(`Tapsi request to ${safePath} failed. Retry later.`);
  }

  /**
   * Tapsi's web app refreshes by posting grant_type=refresh_token with the
   * literal refresh_token "__EMPTY__" and its cookies; the server rotates the
   * cookie. This mirrors that call. Experimental: not live-verified.
   */
  private async refreshOnce(): Promise<boolean> {
    const cookie = this.cookieHeaderOrUndefined();
    if (cookie === undefined) return false;

    try {
      const response = await fetch(TAPSI_TOKEN_URL, {
        method: "POST",
        headers: {
          Accept: "application/json",
          "Content-Type": "application/x-www-form-urlencoded",
          "User-Agent": USER_AGENT,
          "x-agent": X_AGENT,
          Origin: TAPSI_APP_ORIGIN,
          Referer: `${TAPSI_APP_ORIGIN}/`,
          Cookie: cookie,
        },
        body: new URLSearchParams({
          grant_type: "refresh_token",
          refresh_token: "__EMPTY__",
          client_id: "tapsi.cab.passenger",
          scope: "PASSENGER",
          device_info: JSON.stringify({ platform: "WEBAPP", product: "PASSENGER" }),
        }),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });

      this.mergeSetCookies(response);
      if (!response.ok) return false;

      const raw = await response.text();
      const parsed = parseJson(raw);
      this.adoptTokensFromBody(parsed);
      return true;
    } catch {
      return false;
    }
  }

  private adoptTokensFromBody(body: unknown): void {
    const data = isObject(body) && isObject(body.data) ? body.data : body;
    if (!isObject(data)) return;
    const accessToken = str(data.access_token);
    const refreshToken = str(data.refresh_token);
    if (accessToken === undefined && refreshToken === undefined) return;

    const cookies = this.session?.cookies ?? [];
    if (accessToken !== undefined) {
      cookies.push(cookie("token", accessToken, ".tapsi.cab"));
    }
    if (refreshToken !== undefined) {
      cookies.push(cookie("refreshToken", refreshToken, ".tapsi.cab"));
    }
    this.saveSession({
      version: 1,
      cookies: dedupeCookies(cookies),
      ...(this.session?.phoneMasked !== undefined && { phoneMasked: this.session.phoneMasked }),
      ...(this.session?.userId !== undefined && { userId: this.session.userId }),
      savedAt: new Date().toISOString(),
    });
  }

  private mergeSetCookies(response: Response): void {
    const headers = response.headers;
    const values =
      typeof headers.getSetCookie === "function"
        ? headers.getSetCookie()
        : [headers.get("set-cookie")].filter((value): value is string => value !== null);
    if (values.length === 0) return;

    const cookies = [...(this.session?.cookies ?? [])];
    for (const value of values) {
      const parsed = parseSetCookie(value);
      if (parsed === undefined || !isTapsiDomain(parsed.domain)) continue;
      const index = cookies.findIndex(
        (existing) =>
          existing.name === parsed.name &&
          existing.domain === parsed.domain &&
          existing.path === parsed.path,
      );
      if (parsed.expires !== undefined && parsed.expires <= Date.now()) {
        if (index >= 0) cookies.splice(index, 1);
      } else if (index >= 0) {
        cookies[index] = parsed;
      } else {
        cookies.push(parsed);
      }
    }

    this.saveSession({
      version: 1,
      cookies: dedupeCookies(cookies),
      ...(this.session?.phoneMasked !== undefined && { phoneMasked: this.session.phoneMasked }),
      ...(this.session?.userId !== undefined && { userId: this.session.userId }),
      savedAt: new Date().toISOString(),
    });
  }

  private cookieHeader(): string {
    const header = this.cookieHeaderOrUndefined();
    if (header === undefined) {
      throw new TapsiApiError(
        "Not signed in to Tapsi. Call tapsi_login to open Tapsi's own sign-in page.",
        { status: 401, code: "NOT_LOGGED_IN" },
      );
    }
    return header;
  }

  private cookieHeaderOrUndefined(): string | undefined {
    if (this.session === undefined) return undefined;
    const now = Date.now();
    const active = this.session.cookies.filter(
      (item) =>
        isUsableCookieValue(item.value) &&
        item.name !== "" &&
        (item.expires === undefined || item.expires > now) &&
        isTapsiDomain(item.domain),
    );
    if (!active.some((item) => item.name === "token")) return undefined;
    return active.map((item) => `${item.name}=${item.value}`).join("; ");
  }

  private saveSession(session: StoredSession): void {
    this.session = session;
    mkdirSync(dirname(this.authFile), { recursive: true, mode: 0o700 });
    writeFileSync(this.authFile, `${JSON.stringify(session, null, 2)}\n`, { mode: 0o600 });
    chmodSync(this.authFile, 0o600);
  }
}

export function defaultTapsiHome(): string {
  const configured = process.env.TAPSI_MCP_HOME?.trim();
  return configured === undefined || configured === ""
    ? join(homedir(), ".diyar", "tapsi")
    : configured;
}

export function defaultAuthFile(): string {
  return join(defaultTapsiHome(), "auth.json");
}

function loadSession(file: string): StoredSession | undefined {
  try {
    const raw = JSON.parse(readFileSync(file, "utf8")) as unknown;
    if (!isObject(raw)) return undefined;
    const rawCookies = Array.isArray(raw.cookies) ? raw.cookies : [];
    const cookies = rawCookies.filter(isStoredCookie);
    if (cookies.length === 0) return undefined;
    const phoneMasked = str(raw.phoneMasked);
    const userId = str(raw.userId);
    return {
      version: 1,
      cookies,
      ...(phoneMasked !== undefined && { phoneMasked }),
      ...(userId !== undefined && { userId }),
      savedAt: str(raw.savedAt) ?? new Date().toISOString(),
    };
  } catch {
    return undefined;
  }
}

function isStoredCookie(value: unknown): value is StoredCookie {
  if (!isObject(value)) return false;
  return (
    str(value.name) !== undefined &&
    str(value.value) !== undefined &&
    str(value.domain) !== undefined &&
    str(value.path) !== undefined
  );
}

function dedupeCookies(cookies: StoredCookie[]): StoredCookie[] {
  const map = new Map<string, StoredCookie>();
  for (const item of cookies) {
    map.set(`${item.name}|${item.domain}|${item.path}`, item);
  }
  return [...map.values()];
}

function isTapsiDomain(domain: string): boolean {
  const clean = domain.replace(/^\./, "");
  return clean === "tapsi.cab" || clean.endsWith(".tapsi.cab");
}

function isUsableCookieValue(value: string): boolean {
  const cleaned = value.trim().replace(/^"|"$/g, "");
  return cleaned !== "" && cleaned !== "null" && cleaned !== "undefined";
}

function cookie(name: string, value: string, domain: string): StoredCookie {
  return { name, value, domain, path: "/", secure: true };
}

function parseSetCookie(value: string): StoredCookie | undefined {
  const parts = value.split(";").map((part) => part.trim());
  const first = parts[0];
  if (first === undefined) return undefined;
  const equals = first.indexOf("=");
  if (equals <= 0) return undefined;
  const name = first.slice(0, equals).trim();
  const cookieValue = first.slice(equals + 1).trim();
  if (name === "") return undefined;

  const parsed: StoredCookie = {
    name,
    value: cookieValue,
    domain: ".tapsi.cab",
    path: "/",
  };
  for (const attribute of parts.slice(1)) {
    const [rawKey, ...rest] = attribute.split("=");
    const key = (rawKey ?? "").trim().toLowerCase();
    const attributeValue = rest.join("=").trim();
    if (key === "domain" && attributeValue !== "") parsed.domain = attributeValue;
    if (key === "path" && attributeValue !== "") parsed.path = attributeValue;
    if (key === "expires") {
      const parsedDate = Date.parse(attributeValue);
      if (Number.isFinite(parsedDate)) parsed.expires = parsedDate;
    }
    if (key === "max-age") {
      const seconds = Number(attributeValue);
      if (Number.isFinite(seconds)) parsed.expires = Date.now() + seconds * 1000;
    }
    if (key === "httponly") parsed.httpOnly = true;
    if (key === "secure") parsed.secure = true;
    if (key === "samesite" && attributeValue !== "") parsed.sameSite = attributeValue;
  }
  return parsed;
}

function httpError(
  method: string,
  path: string,
  status: number,
  message: string,
  code: string | undefined,
  action: boolean,
  actionLabel: string | undefined,
): TapsiApiError {
  const codeText = code === undefined ? "" : ` ${code}`;
  const said = message === "" ? "" : ` Tapsi said: ${message}`;
  if (!action) {
    return new TapsiApiError(
      `Tapsi ${method} ${path} failed (HTTP ${status}${codeText}).${said} Check the request and retry.`,
      { status, ...(code !== undefined && { code }), retryable: status === 429 || status >= 500 },
    );
  }

  const label = actionLabel ?? "The action";
  if (status === 429 || status >= 500) {
    return new TapsiApiError(
      `${label} failed (HTTP ${status}${codeText}). The request may have reached Tapsi. Do NOT retry automatically: check the ride status or the Tapsi app first.${said}`,
      {
        status,
        ...(code !== undefined && { code }),
        retryable: true,
        mayHaveSucceeded: true,
      },
    );
  }

  const nextStep = /cancel/i.test(label)
    ? "Check the ride status before trying again."
    : "Get a new quote and ask the user again.";
  return new TapsiApiError(
    `${label} was rejected (HTTP ${status}${codeText}). Nothing was booked or changed.${said} ${nextStep}`,
    { status, ...(code !== undefined && { code }) },
  );
}

function actionNetworkMessage(label: string | undefined): string {
  return `${label ?? "The action"} failed before Tapsi answered. It may have been accepted. Do NOT retry automatically: check the ride status or the Tapsi app first.`;
}

function unwrap(body: unknown, path: string): unknown {
  if (!isObject(body)) return body;
  const result = body.result;
  if (typeof result === "string") {
    if (result === "OK") return body.data ?? body;
    const message = extractMessage(body) ?? "Tapsi returned an error.";
    throw new TapsiApiError(`Tapsi ${path} failed: ${message}`, {
      code: extractCode(body),
    });
  }
  if (isObject(body.data) && typeof body.data.message === "string" && body.data.message !== "") {
    throw new TapsiApiError(`Tapsi ${path} failed: ${body.data.message}`, {
      code: extractCode(body),
    });
  }
  return body;
}

function parseJson(raw: string): unknown {
  const text = raw.trim();
  if (text === "") return {};
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return { message: text.slice(0, 300) };
  }
}

function extractMessage(body: unknown): string | undefined {
  if (typeof body === "string") return body.trim().slice(0, 300) || undefined;
  if (!isObject(body)) return undefined;
  const data = isObject(body.data) ? body.data : undefined;
  const details = Array.isArray(body.details) ? body.details : [];
  const firstDetail = details[0];
  for (const value of [
    body.message,
    body.error_description,
    body.error,
    data?.message,
    data?.code,
    isObject(firstDetail) ? firstDetail.code : undefined,
  ]) {
    const text = str(value);
    if (text !== undefined) return text.slice(0, 300);
  }
  return undefined;
}

function extractCode(body: unknown): string | undefined {
  if (!isObject(body)) return undefined;
  const data = isObject(body.data) ? body.data : undefined;
  return str(body.code) ?? str(data?.code);
}

function sleep(milliseconds: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, milliseconds);
  });
}

export function maskPhone(phone: string | undefined): string | undefined {
  const digits = phone?.replace(/\D/g, "");
  if (digits === undefined || digits === "") return undefined;
  if (digits.length < 7) return `${digits.slice(0, 2)}****`;
  return `${digits.slice(0, 5)}****${digits.slice(-3)}`;
}

function str(value: unknown): string | undefined {
  if (typeof value === "string" && value.trim() !== "") return value;
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  return undefined;
}

function isObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}
