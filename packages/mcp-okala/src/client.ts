import { accountFromToken, redactSecrets, secretValues, SessionStore } from "./auth.js";

/**
 * Thin HTTP client for Okala's own web API (apigateway.okala.com). The paths
 * come from the public Next.js web app bundle; they are undocumented and may
 * change at any time. Read requests retry 429/5xx; cart and order actions do
 * not, because the action may already have happened.
 */

export const API_BASE = "https://apigateway.okala.com/api/";
export const USER_AGENT = "diyar-mcp/okala (+https://github.com/Kia-Karami/Diyar)";
export const SITE_ORIGIN = "https://www.okala.com";

// Public OAuth client embedded in Okala's own web app; used only to refresh the
// user's own captured session, exactly as the web app does.
const WEB_CLIENT_ID = "customer_client_id";
const WEB_CLIENT_SECRET = "u_M{'57j!%LI21#";

const REQUEST_TIMEOUT_MS = 15_000;
const MAX_RETRIES = 2;
const RETRY_BASE_DELAY_MS = 400;
const MAX_RETRY_DELAY_MS = 5_000;
export const CACHE_TTL_MS = 60_000;

export type OkalaErrorCode =
  | "not_logged_in"
  | "unauthorized"
  | "rate_limited"
  | "server_error"
  | "network_error"
  | "invalid_response"
  | "not_found"
  | "http_error"
  | "unverified";

export class OkalaError extends Error {
  readonly code: OkalaErrorCode;
  readonly status: number | undefined;
  /** True when an action may have reached Okala even though we saw an error. */
  readonly maybeCompleted: boolean;

  constructor(
    code: OkalaErrorCode,
    message: string,
    options: { status?: number; maybeCompleted?: boolean } = {},
  ) {
    super(message);
    this.name = "OkalaError";
    this.code = code;
    this.status = options.status;
    this.maybeCompleted = options.maybeCompleted ?? false;
  }
}

interface CachedResponse {
  body: unknown;
  expiresAt: number;
}

interface RequestOptions {
  /** Send the user's bearer token. Set false for public catalog reads. */
  auth: boolean;
  /** This request changes the cart or places an order. */
  action: boolean;
  /** Cache successful GET responses for a short TTL. */
  cache: boolean;
}

const cache = new Map<string, CachedResponse>();

export function clearCache(): void {
  cache.clear();
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function retryDelay(attempt: number): number {
  return Math.min(RETRY_BASE_DELAY_MS * 2 ** attempt, MAX_RETRY_DELAY_MS);
}

function asString(value: unknown): string | undefined {
  return typeof value === "string" && value.length > 0 ? value : undefined;
}

function asObject(value: unknown): Record<string, unknown> | undefined {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
}

function extractMessage(body: unknown): string | undefined {
  if (typeof body === "string" && body.trim().length > 0) {
    return body.trim().slice(0, 300);
  }
  const object = asObject(body);
  if (object === undefined) {
    return undefined;
  }
  for (const key of ["message", "error_description", "error", "title"]) {
    const value = asString(object[key]);
    if (value !== undefined) {
      return value.slice(0, 300);
    }
  }
  const errors = asObject(object.errors);
  if (errors !== undefined) {
    const parts = Object.values(errors)
      .flatMap((value) => (Array.isArray(value) ? value : [value]))
      .filter((value): value is string => typeof value === "string" && value.length > 0);
    if (parts.length > 0) {
      return parts.join("; ").slice(0, 300);
    }
  }
  const data = asObject(object.data);
  const nested = asString(data?.message);
  return nested === undefined ? undefined : nested.slice(0, 300);
}

export class OkalaClient {
  constructor(
    private readonly store: SessionStore = new SessionStore(),
    private readonly fetchImpl: typeof fetch = fetch,
  ) {}

  isLoggedIn(): boolean {
    return this.store.isLoggedIn();
  }

  whoami(): {
    logged_in: boolean;
    account: { id_masked: string } | null;
    session: { saved_at: string; expires_at: string | null } | null;
  } {
    const session = this.store.load();
    if (session === undefined) {
      return { logged_in: false, account: null, session: null };
    }
    return {
      logged_in: true,
      account: {
        id_masked: session.customer_id_masked ?? accountFromToken(session.token) ?? "****",
      },
      session: { saved_at: session.saved_at, expires_at: session.expires_at },
    };
  }

  logout(): void {
    this.store.clear();
  }

  /** Authenticated GET. Retries 429/5xx and refreshes once on 401. */
  async get<T = unknown>(path: string, options: Partial<RequestOptions> = {}): Promise<T> {
    const requestOptions: RequestOptions = {
      auth: options.auth ?? true,
      action: false,
      cache: options.cache ?? true,
    };
    return (await this.request("GET", path, undefined, requestOptions)) as T;
  }

  /** Public GET (catalog), no bearer token. Retries 429/5xx. */
  async getPublic<T = unknown>(path: string): Promise<T> {
    return (await this.request("GET", path, undefined, {
      auth: false,
      action: false,
      cache: true,
    })) as T;
  }

  /**
   * POST that changes the cart or places an order. Never retried on a network
   * error or 5xx. A 401 is safe to refresh and retry once because no action ran.
   */
  async post<T = unknown>(path: string, body: unknown): Promise<T> {
    return (await this.request("POST", path, body, {
      auth: true,
      action: true,
      cache: false,
    })) as T;
  }

  private async request(
    method: string,
    path: string,
    body: unknown,
    options: RequestOptions,
  ): Promise<unknown> {
    const url = `${API_BASE}${path.replace(/^\//, "")}`;
    const cacheKey = `${method} ${url}`;
    if (options.cache) {
      const cached = cache.get(cacheKey);
      if (cached !== undefined && cached.expiresAt > Date.now()) {
        return cached.body;
      }
    }

    if (options.auth && !this.store.isLoggedIn()) {
      throw new OkalaError(
        "not_logged_in",
        "Not signed in to Okala. Call okala_login first; it opens Okala's own sign-in page.",
      );
    }

    let refreshed = false;
    for (let attempt = 0; ; attempt += 1) {
      const session = this.store.load();
      if (options.auth && session === undefined) {
        throw new OkalaError(
          "not_logged_in",
          "Not signed in to Okala. Call okala_login first; it opens Okala's own sign-in page.",
        );
      }

      let response: Response;
      try {
        response = await this.fetchImpl(url, {
          method,
          headers: this.headers(options.auth, session?.token),
          body: body === undefined ? undefined : JSON.stringify(body),
          signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
        });
      } catch {
        if (options.action) {
          throw new OkalaError(
            "network_error",
            "Could not reach Okala. The request may have reached Okala and the change may have happened. " +
              "Do not retry automatically; check okala_cart_view or the Okala app first.",
            { maybeCompleted: true },
          );
        }
        if (attempt >= MAX_RETRIES) {
          throw new OkalaError(
            "network_error",
            "Could not reach Okala. Check the network connection, then try again.",
          );
        }
        await sleep(retryDelay(attempt));
        continue;
      }

      if (
        response.status === 401 &&
        options.auth &&
        !refreshed &&
        this.store.load()?.refresh_token
      ) {
        refreshed = true;
        await this.refresh();
        continue;
      }

      if (!response.ok) {
        if (
          !options.action &&
          (response.status === 429 || response.status >= 500) &&
          attempt < MAX_RETRIES
        ) {
          await sleep(retryDelay(attempt));
          continue;
        }
        throw await this.errorFromResponse(response, options.action, session);
      }

      const parsed = await this.parseBody(response, options.action, session);
      if (options.cache) {
        if (cache.size >= 100) {
          const oldest = cache.keys().next().value;
          if (typeof oldest === "string") {
            cache.delete(oldest);
          }
        }
        cache.set(cacheKey, { body: parsed, expiresAt: Date.now() + CACHE_TTL_MS });
      }
      return parsed;
    }
  }

  private headers(auth: boolean, token: string | undefined): Record<string, string> {
    const headers: Record<string, string> = {
      Accept: "application/json",
      "Content-Type": "application/json",
      "User-Agent": USER_AGENT,
      source: "okala",
      "ui-version": "2.0",
      "X-Skip-Authorization": auth ? "false" : "true",
      Origin: SITE_ORIGIN,
      Referer: `${SITE_ORIGIN}/`,
    };
    if (auth && token !== undefined) {
      headers.Authorization = `Bearer ${token}`;
    }
    return headers;
  }

  private async errorFromResponse(
    response: Response,
    action: boolean,
    session: ReturnType<SessionStore["load"]>,
  ): Promise<OkalaError> {
    const text = await response.text().catch(() => "");
    let body: unknown = text;
    if (text.trim().length > 0) {
      try {
        body = JSON.parse(text) as unknown;
      } catch {
        /* keep text */
      }
    }
    const raw = extractMessage(body) ?? `HTTP ${response.status}`;
    const message = redactSecrets(raw, secretValues(session));
    const status = response.status;

    if (status === 401) {
      return new OkalaError(
        "unauthorized",
        "Okala rejected the saved session (HTTP 401). Call okala_login to sign in again.",
        { status },
      );
    }
    if (status === 429) {
      return new OkalaError(
        "rate_limited",
        "Okala is rate-limiting requests (HTTP 429). Wait about a minute, then try again." +
          (action ? " Nothing was changed according to this response." : ""),
        { status },
      );
    }
    if (status === 404) {
      return new OkalaError(
        "not_found",
        `Okala returned 404 (not found): ${message}. Check the product id or store id, then try again.`,
        { status },
      );
    }
    if (status >= 500) {
      return new OkalaError(
        "server_error",
        `Okala returned a server error (HTTP ${status}): ${message}. ` +
          (action
            ? "The request may have been processed; do not retry automatically. Check okala_cart_view or the Okala app first."
            : "Try again in a minute."),
        { status, maybeCompleted: action },
      );
    }
    return new OkalaError(
      "http_error",
      `Okala returned HTTP ${status}: ${message}.` +
        (action ? " Nothing was changed according to this response." : " Try again."),
      { status },
    );
  }

  private async parseBody(
    response: Response,
    action: boolean,
    session: ReturnType<SessionStore["load"]>,
  ): Promise<unknown> {
    let text: string;
    try {
      text = await response.text();
    } catch {
      if (action) {
        throw new OkalaError(
          "network_error",
          "The Okala response was cut off while reading it. The action may have completed. " +
            "Do not retry automatically; check okala_cart_view or the Okala app first.",
          { maybeCompleted: true },
        );
      }
      throw new OkalaError(
        "invalid_response",
        "The Okala response was cut off while reading it. Try again.",
      );
    }

    if (text.trim().length === 0) {
      return {};
    }
    try {
      return JSON.parse(text) as unknown;
    } catch {
      if (action) {
        // A 2xx with a non-JSON body can still mean the change happened.
        return { raw: redactSecrets(text.slice(0, 500), secretValues(session)) };
      }
      throw new OkalaError(
        "invalid_response",
        "Okala returned a non-JSON response. The public API may have changed; try again later.",
      );
    }
  }

  /**
   * Refresh the access token once, exactly as the Okala web app does. Persists
   * the new token pair so later calls use it.
   */
  private async refresh(): Promise<void> {
    const session = this.store.load();
    const refreshToken = session?.refresh_token;
    if (session === undefined || refreshToken === undefined || refreshToken.length === 0) {
      throw new OkalaError(
        "unauthorized",
        "The Okala session expired and there is no refresh token. Call okala_login to sign in again.",
      );
    }

    const form = new URLSearchParams({
      grant_type: "refresh_token",
      client_id: WEB_CLIENT_ID,
      client_secret: WEB_CLIENT_SECRET,
      scope: "offline_access",
      refresh_token: refreshToken,
    });

    let response: Response;
    try {
      response = await this.fetchImpl(`${API_BASE}v1/accounts/tokens`, {
        method: "POST",
        headers: {
          Accept: "application/json",
          "Content-Type": "application/x-www-form-urlencoded",
          "User-Agent": USER_AGENT,
          "X-Skip-Authorization": "true",
          Origin: SITE_ORIGIN,
          Referer: `${SITE_ORIGIN}/`,
        },
        body: form.toString(),
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
    } catch {
      throw new OkalaError(
        "network_error",
        "Could not reach Okala to refresh the session. Call okala_login to sign in again.",
      );
    }

    if (!response.ok) {
      throw new OkalaError(
        "unauthorized",
        "The Okala session expired. Call okala_login to sign in again.",
        { status: response.status },
      );
    }

    const body = (await response.json().catch(() => undefined)) as unknown;
    const object = asObject(body);
    const accessToken = asString(object?.access_token) ?? asString(object?.accessToken);
    const newRefresh = asString(object?.refresh_token) ?? asString(object?.refreshToken);
    if (accessToken === undefined) {
      throw new OkalaError(
        "unauthorized",
        "Okala did not return a refreshed session. Call okala_login to sign in again.",
      );
    }
    const updated = this.store.updateTokens(accessToken, newRefresh);
    if (updated === undefined) {
      throw new OkalaError(
        "unauthorized",
        "The saved Okala session is no longer usable. Call okala_login to sign in again.",
      );
    }
  }
}
