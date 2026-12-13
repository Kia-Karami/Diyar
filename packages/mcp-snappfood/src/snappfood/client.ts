import { chmodSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";

/**
 * HTTP client for Snappfood's public web app API.
 *
 * The PWA at https://snappfood.ir calls its own search endpoints and the
 * api-gateway at https://apigw.snappfood.ir. It authenticates with the cookies
 * `jwt-access_token` / `jwt-refresh_token`, and sends the access token as
 * `Authorization: Bearer ...`. This client replays a session captured by
 * BrowserLogin. Undocumented and experimental; see README.
 */

export const SNAPPFOOD_WEB = "https://snappfood.ir";
export const SNAPPFOOD_GATEWAY = "https://apigw.snappfood.ir";
export const SEARCH_PATH = "/search/api/v4/restaurant/search";
export const VENDOR_DETAILS_PATH = "/menu-read-model/vendor-details";
export const MENU_PATH = "/menu-read-model";
export const BASKET_PATH = "/mobile/v2/basket/";
export const ORDER_PATH = "/mobile/v1/order/new";

const USER_AGENT = "diyar-mcp/snappfood (+https://github.com/Kia-Karami/Diyar)";
const TIMEOUT_MS = 15_000;
const RETRY_DELAYS_MS = [250, 750];

export interface StoredSession {
  version: 1;
  accessToken: string;
  refreshToken?: string;
  phoneMasked?: string;
  savedAt: string;
}

export interface AdoptSessionInput {
  accessToken: string;
  refreshToken?: string;
  phoneMasked?: string;
}

export interface ClientOptions {
  authFile?: string;
  webBase?: string;
  gatewayBase?: string;
}

export interface CallOptions {
  /**
   * Actions (cart changes, order placement) pass action: true. They are never
   * retried on a network error, timeout, 429 or 5xx because the request may
   * have succeeded.
   */
  action?: boolean;
  actionLabel?: string;
  retry?: boolean;
  headers?: Record<string, string>;
}

export class SnappfoodApiError extends Error {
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
    this.name = "SnappfoodApiError";
    this.status = options.status;
    this.code = options.code;
    this.retryable = options.retryable ?? false;
    this.mayHaveSucceeded = options.mayHaveSucceeded ?? false;
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

export class SnappfoodClient {
  private session: StoredSession | undefined;
  private readonly authFile: string;
  private readonly webBase: string;
  private readonly gatewayBase: string;

  constructor(options: ClientOptions = {}) {
    this.authFile = options.authFile ?? defaultAuthFile();
    this.webBase = options.webBase ?? SNAPPFOOD_WEB;
    this.gatewayBase = options.gatewayBase ?? SNAPPFOOD_GATEWAY;
    this.session = loadSession(this.authFile);
  }

  isLoggedIn(): boolean {
    return this.session !== undefined && this.session.accessToken !== "";
  }

  whoami(): LoginInfo {
    const loggedIn = this.isLoggedIn();
    return {
      loggedIn,
      ...(this.session?.phoneMasked !== undefined && { phoneMasked: this.session.phoneMasked }),
      ...(loggedIn && this.session?.savedAt !== undefined && { since: this.session.savedAt }),
    };
  }

  /** Stores tokens captured from a signed-in Snappfood web session. */
  adoptSession(input: AdoptSessionInput): void {
    const accessToken = cleanValue(input.accessToken);
    if (accessToken === undefined) return;
    const refreshToken = cleanValue(input.refreshToken);
    this.saveSession({
      version: 1,
      accessToken,
      ...(refreshToken !== undefined && { refreshToken }),
      ...(input.phoneMasked !== undefined && { phoneMasked: input.phoneMasked }),
      savedAt: new Date().toISOString(),
    });
  }

  logout(): void {
    this.session = undefined;
    mkdirSync(dirname(this.authFile), { recursive: true, mode: 0o700 });
    writeFileSync(this.authFile, "{}\n", { mode: 0o600 });
    chmodSync(this.authFile, 0o600);
  }

  getWebUrl(path: string): string {
    return `${this.webBase}${path}`;
  }

  getGatewayUrl(path: string): string {
    return `${this.gatewayBase}${path}`;
  }

  /** Public GET (search, menu). Sends the session when present, but does not require it. */
  async getPublic<T = unknown>(
    url: string,
    query?: Record<string, string | number | undefined>,
  ): Promise<T> {
    return this.raw<T>(`${url}${toQuery(query)}`, { method: "GET" });
  }

  /**
   * Authenticated call. A 401 is surfaced as an actionable "sign in again"
   * error. The web app refreshes with a NaCl sealed box; this package cannot
   * add that dependency, so there is no automatic refresh (see README).
   */
  async call<T = unknown>(url: string, body: unknown, options: CallOptions = {}): Promise<T> {
    if (!this.isLoggedIn()) {
      throw new SnappfoodApiError(
        "Not signed in to Snappfood. Call the snappfood_login tool first.",
        { status: 401, code: "NOT_LOGGED_IN" },
      );
    }
    return this.raw<T>(url, {
      method: "POST",
      body: JSON.stringify(body),
      ...options,
    });
  }

  async get<T = unknown>(url: string, options: CallOptions = {}): Promise<T> {
    if (!this.isLoggedIn()) {
      throw new SnappfoodApiError(
        "Not signed in to Snappfood. Call the snappfood_login tool first.",
        { status: 401, code: "NOT_LOGGED_IN" },
      );
    }
    return this.raw<T>(url, { method: "GET", ...options });
  }

  private async raw<T>(
    url: string,
    options: { method: string; body?: string } & CallOptions,
  ): Promise<T> {
    const action = options.action === true;
    const retry = options.retry ?? !action;
    const attempts = retry ? 3 : 1;
    const safeUrl = redactUrl(url);
    let lastError: SnappfoodApiError | undefined;

    for (let attempt = 0; attempt < attempts; attempt += 1) {
      try {
        const headers: Record<string, string> = {
          Accept: "application/json",
          "User-Agent": USER_AGENT,
          "X-Is-Bonyan": "true",
          Origin: this.webBase,
          Referer: `${this.webBase}/`,
          locale: "fa-IR",
          ...options.headers,
        };
        if (options.body !== undefined) headers["Content-Type"] = "application/json";
        const session = this.session;
        if (session !== undefined && session.accessToken !== "") {
          headers.Authorization = `Bearer ${session.accessToken}`;
          headers.Cookie = `jwt-access_token=${session.accessToken}`;
        }

        const response = await fetch(url, {
          method: options.method,
          headers,
          body: options.body,
          signal: AbortSignal.timeout(TIMEOUT_MS),
        });
        const raw = await response.text();
        const parsed = parseJson(raw);

        if (response.status === 401) {
          throw new SnappfoodApiError(
            "Snappfood says this session is not authorized. Call snappfood_login to sign in again.",
            { status: 401, code: "UNAUTHORIZED" },
          );
        }

        if (!response.ok) {
          const message = extractMessage(parsed) ?? `HTTP ${response.status}`;
          const code = extractCode(parsed);
          const retryable = response.status === 429 || response.status >= 500;
          const error = httpError(
            options.method,
            safeUrl,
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

        return unwrap(parsed, safeUrl) as T;
      } catch (error) {
        if (error instanceof SnappfoodApiError) throw error;

        const timedOut =
          error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError");
        const detail =
          error instanceof Error ? (error.message.split("\n")[0] ?? "") : String(error);
        const networkError = new SnappfoodApiError(
          action
            ? actionNetworkMessage(options.actionLabel)
            : `Could not reach Snappfood (${safeUrl})${timedOut ? " within 15 seconds" : ""}. Check your network and retry.${detail === "" ? "" : ` (${detail})`}`,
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

    throw (
      lastError ?? new SnappfoodApiError(`Snappfood request to ${safeUrl} failed. Retry later.`)
    );
  }

  private saveSession(session: StoredSession): void {
    this.session = session;
    mkdirSync(dirname(this.authFile), { recursive: true, mode: 0o700 });
    writeFileSync(this.authFile, `${JSON.stringify(session, null, 2)}\n`, { mode: 0o600 });
    chmodSync(this.authFile, 0o600);
  }
}

interface LoginInfo {
  loggedIn: boolean;
  phoneMasked?: string;
  since?: string;
}

export function defaultSnappfoodHome(): string {
  const configured = process.env.SNAPPFOOD_MCP_HOME?.trim();
  return configured === undefined || configured === ""
    ? join(homedir(), ".diyar", "snappfood")
    : configured;
}

export function defaultAuthFile(): string {
  return join(defaultSnappfoodHome(), "auth.json");
}

export function maskPhone(phone: string | undefined): string | undefined {
  const digits = phone?.replace(/\D/g, "");
  if (digits === undefined || digits === "") return undefined;
  if (digits.length < 7) return `${digits.slice(0, 2)}****`;
  return `${digits.slice(0, 5)}****${digits.slice(-3)}`;
}

function loadSession(file: string): StoredSession | undefined {
  try {
    const raw = JSON.parse(readFileSync(file, "utf8")) as unknown;
    if (!isObject(raw)) return undefined;
    const accessToken = cleanValue(str(raw.accessToken));
    if (accessToken === undefined) return undefined;
    const refreshToken = cleanValue(str(raw.refreshToken));
    const phoneMasked = str(raw.phoneMasked);
    return {
      version: 1,
      accessToken,
      ...(refreshToken !== undefined && { refreshToken }),
      ...(phoneMasked !== undefined && { phoneMasked }),
      savedAt: str(raw.savedAt) ?? new Date().toISOString(),
    };
  } catch {
    return undefined;
  }
}

function httpError(
  method: string,
  url: string,
  status: number,
  message: string,
  code: string | undefined,
  action: boolean,
  actionLabel: string | undefined,
): SnappfoodApiError {
  const codeText = code === undefined ? "" : ` ${code}`;
  const said = message === "" ? "" : ` Snappfood said: ${message}`;
  if (!action) {
    return new SnappfoodApiError(
      `Snappfood ${method} ${url} failed (HTTP ${status}${codeText}).${said} Check the request and retry.`,
      { status, ...(code !== undefined && { code }), retryable: status === 429 || status >= 500 },
    );
  }

  const label = actionLabel ?? "The action";
  if (status === 429 || status >= 500) {
    return new SnappfoodApiError(
      `${label} failed (HTTP ${status}${codeText}). The request may have reached Snappfood. Do NOT retry automatically: check the Snappfood app first.${said}`,
      {
        status,
        ...(code !== undefined && { code }),
        retryable: true,
        mayHaveSucceeded: true,
      },
    );
  }

  return new SnappfoodApiError(
    `${label} was rejected (HTTP ${status}${codeText}). Nothing was ordered or changed.${said} Check the cart and address, then try again.`,
    { status, ...(code !== undefined && { code }) },
  );
}

function actionNetworkMessage(label: string | undefined): string {
  return `${label ?? "The action"} failed before Snappfood answered. It may have been accepted. Do NOT retry automatically: check the Snappfood app first.`;
}

function unwrap(body: unknown, url: string): unknown {
  if (!isObject(body)) return body;
  if (body.status === false) {
    const message = extractMessage(body) ?? "Snappfood returned an error.";
    throw new SnappfoodApiError(`Snappfood ${url} failed: ${message}`, {
      code: extractCode(body),
    });
  }
  if (body.success === false) {
    const message = extractMessage(body) ?? "Snappfood returned an error.";
    throw new SnappfoodApiError(`Snappfood ${url} failed: ${message}`, {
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
  const error = isObject(body.error) ? body.error : undefined;
  for (const value of [
    body.message,
    body.error_description,
    error?.message,
    error?.code,
    data?.message,
    body.error,
  ]) {
    const text = str(value);
    if (text !== undefined) return text.slice(0, 300);
  }
  return undefined;
}

function extractCode(body: unknown): string | undefined {
  if (!isObject(body)) return undefined;
  const data = isObject(body.data) ? body.data : undefined;
  const error = isObject(body.error) ? body.error : undefined;
  const code = str(error?.code) ?? str(body.code) ?? str(data?.code);
  return code;
}

function toQuery(query?: Record<string, string | number | undefined>): string {
  if (query === undefined) return "";
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value !== undefined && value !== "") params.set(key, String(value));
  }
  const text = params.toString();
  return text === "" ? "" : `?${text}`;
}

/** Drops query values and any user-info segment before an error can echo a URL. */
function redactUrl(url: string): string {
  try {
    const parsed = new URL(url);
    parsed.search = parsed.search === "" ? "" : "?…";
    return `${parsed.origin}${parsed.pathname}`;
  } catch {
    return url.split("?")[0] ?? url;
  }
}

function cleanValue(value: string | undefined): string | undefined {
  if (value === undefined) return undefined;
  const cleaned = value.trim().replace(/^"|"$/g, "");
  return cleaned === "" || cleaned === "null" || cleaned === "undefined" ? undefined : cleaned;
}

function str(value: unknown): string | undefined {
  if (typeof value === "string" && value.trim() !== "") return value;
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  return undefined;
}

function isObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function sleep(milliseconds: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, milliseconds);
  });
}
