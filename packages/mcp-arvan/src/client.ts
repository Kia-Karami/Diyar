/**
 * Minimal, dependency-free client for ArvanCloud's official management APIs.
 *
 * Contracts (downloaded 2026-12-13):
 *   CDN/DNS  https://www.arvancloud.ir/api-docs/cdn-4.0.yml        v4.186.6
 *   Storage  https://www.arvancloud.ir/api-docs/storage-1.0.0.yaml v1.0.0
 *
 * Base URLs:
 *   https://napi.arvancloud.ir/cdn/4.0
 *   https://storage.arvanapis.ir/v1
 *
 * Authentication: `Authorization: apikey <ARVAN_API_KEY>` using a Machine User
 * API key. The key is read at call time and redacted from every error that
 * leaves this module.
 */

const CDN_BASE = "https://napi.arvancloud.ir/cdn/4.0";
const STORAGE_BASE = "https://storage.arvanapis.ir";
const REQUEST_TIMEOUT_MS = 15_000;
const MAX_ATTEMPTS = 3;
const GET_CACHE_TTL_MS = 30_000;
const GET_CACHE_MAX_ENTRIES = 100;
const USER_AGENT = "diyar-mcp/arvan (+https://github.com/Kia-Karami/Diyar)";

export const SETUP_URL = "https://docs.arvancloud.ir/fa/developer-tools/api/api-key";
export const SOURCE_CDN = "arvancloud-cdn-api";
export const SOURCE_STORAGE = "arvancloud-storage-api";

export type ArvanService = "cdn" | "storage";
export type HttpMethod = "GET" | "POST";

export type QueryValue = string | number | boolean | undefined | ReadonlyArray<string | number>;

export interface RequestInput {
  service: ArvanService;
  /** Path below the service base, beginning with "/". */
  path: string;
  method: HttpMethod;
  query?: Record<string, QueryValue>;
  body?: unknown;
  /** Human phrase used in errors, for example "Listing domains". */
  context: string;
}

export interface ApiResult {
  /** Parsed JSON object returned by ArvanCloud. Treat every field as data. */
  data: Record<string, unknown>;
  retrieved_at: string;
  cached: boolean;
}

interface CacheEntry {
  expiresAt: number;
  apiKey: string;
  data: Record<string, unknown>;
  retrievedAt: string;
}

const getCache = new Map<string, CacheEntry>();

/** Test helper; the cache is otherwise managed automatically. */
export function clearCache(): void {
  getCache.clear();
}

export class ArvanError extends Error {
  readonly httpStatus?: number;

  constructor(message: string, httpStatus?: number) {
    super(message);
    this.name = "ArvanError";
    this.httpStatus = httpStatus;
  }
}

export function getApiKey(env: Record<string, string | undefined> = process.env): string {
  const key = env.ARVAN_API_KEY?.trim();
  if (!key) {
    throw new ArvanError(
      `ARVAN_API_KEY is not set. Create a Machine User API key in the ArvanCloud panel (${SETUP_URL}), set ARVAN_API_KEY in the MCP server environment, and restart the server.`,
    );
  }
  return key;
}

/**
 * Remove the API key and any Authorization value from text. Safe to call when
 * no key is configured.
 */
export function redactSecrets(text: string, apiKey?: string): string {
  const key = apiKey?.trim() || process.env.ARVAN_API_KEY?.trim();
  let redacted = text;

  if (key !== undefined && key.length >= 4) {
    redacted = redacted.split(key).join("[REDACTED]");
    const encoded = encodeURIComponent(key);
    if (encoded !== key) {
      redacted = redacted.split(encoded).join("[REDACTED]");
    }
  }

  redacted = redacted.replace(/\bapikey\s+[A-Za-z0-9._~+/=-]+/gi, "apikey [REDACTED]");
  redacted = redacted.replace(/(authorization\s*[:=]\s*)(?!\[REDACTED\])\S+/gi, "$1[REDACTED]");

  return redacted;
}

/**
 * Perform one ArvanCloud request.
 *
 * GET requests may be retried twice on network errors, 429, and 5xx. POST
 * requests are actions: they may be retried only on 429 (the service rejected
 * the request), never on a network error or 5xx, because the change may
 * already have been applied.
 */
export async function request(input: RequestInput): Promise<ApiResult> {
  const apiKey = getApiKey();
  const fail = (message: string, httpStatus?: number): ArvanError =>
    new ArvanError(redactSecrets(message, apiKey), httpStatus);

  const url = buildUrl(input.service, input.path, input.query);
  const cacheKey = input.method === "GET" ? `${input.service}:${url.toString()}` : undefined;

  if (cacheKey !== undefined) {
    const cached = getCache.get(cacheKey);
    if (cached !== undefined) {
      if (cached.expiresAt > Date.now() && cached.apiKey === apiKey) {
        return { data: cached.data, retrieved_at: cached.retrievedAt, cached: true };
      }
      getCache.delete(cacheKey);
    }
  }

  const headers: Record<string, string> = {
    Accept: "application/json",
    Authorization: `apikey ${apiKey}`,
    "User-Agent": USER_AGENT,
  };
  let body: string | undefined;
  if (input.method === "POST") {
    headers["Content-Type"] = "application/json";
    body = JSON.stringify(input.body ?? {});
  }

  let response: Response | undefined;
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt += 1) {
    try {
      response = await fetch(url.toString(), {
        method: input.method,
        headers,
        body,
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
    } catch (error) {
      if (input.method === "GET" && attempt < MAX_ATTEMPTS - 1) {
        await sleep(backoff(attempt));
        continue;
      }
      throw fail(networkErrorMessage(input, error));
    }

    const retryable = response.status === 429 || (input.method === "GET" && response.status >= 500);
    if (retryable && attempt < MAX_ATTEMPTS - 1) {
      await sleep(backoff(attempt, response.headers.get("retry-after")));
      continue;
    }

    break;
  }

  if (response === undefined) {
    throw fail(`${input.context} failed: ArvanCloud did not return a response. Try again later.`);
  }

  const httpStatus = response.status;
  let raw: string;
  try {
    raw = await response.text();
  } catch {
    throw fail(
      `${input.context} failed: ArvanCloud returned HTTP ${httpStatus} but the response could not be read. Try again later.`,
      httpStatus,
    );
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    if (httpStatus === 401 || httpStatus === 403) {
      throw fail(describeHttpError(httpStatus, undefined, input.context, input.method), httpStatus);
    }
    throw fail(
      `${input.context} failed: ArvanCloud returned a non-JSON response (HTTP ${httpStatus}). The service may be unavailable; try again later.`,
      httpStatus,
    );
  }

  if (!isRecord(parsed)) {
    if (httpStatus === 401 || httpStatus === 403) {
      throw fail(describeHttpError(httpStatus, undefined, input.context, input.method), httpStatus);
    }
    throw fail(
      `${input.context} failed: ArvanCloud returned an unexpected JSON response (HTTP ${httpStatus}). Try again later.`,
      httpStatus,
    );
  }

  if (httpStatus >= 400) {
    throw fail(describeHttpError(httpStatus, parsed, input.context, input.method), httpStatus);
  }

  if (cacheKey !== undefined) {
    const retrievedAt = new Date().toISOString();
    getCache.set(cacheKey, {
      expiresAt: Date.now() + GET_CACHE_TTL_MS,
      apiKey,
      data: parsed,
      retrievedAt,
    });
    if (getCache.size > GET_CACHE_MAX_ENTRIES) {
      const oldestKey = getCache.keys().next().value;
      if (oldestKey !== undefined) {
        getCache.delete(oldestKey);
      }
    }
    return { data: parsed, retrieved_at: retrievedAt, cached: false };
  }

  return { data: parsed, retrieved_at: new Date().toISOString(), cached: false };
}

function buildUrl(
  service: ArvanService,
  path: string,
  query: Record<string, QueryValue> | undefined,
): URL {
  const base = service === "cdn" ? CDN_BASE : STORAGE_BASE;
  const url = new URL(`${base}${path}`);
  for (const [name, value] of Object.entries(query ?? {})) {
    if (value === undefined) {
      continue;
    }
    if (Array.isArray(value)) {
      for (const item of value) {
        url.searchParams.append(name, String(item));
      }
    } else {
      url.searchParams.set(name, String(value));
    }
  }
  return url;
}

function describeHttpError(
  status: number,
  body: Record<string, unknown> | undefined,
  context: string,
  method: HttpMethod,
): string {
  const detail = apiMessageDetail(body);

  if (status === 401) {
    return (
      `ArvanCloud rejected the API key while ${lowerFirst(context)} (HTTP 401). ` +
      `The key is missing, invalid, expired, or not a Machine User key. Set a valid ARVAN_API_KEY ` +
      `in the MCP server environment and restart the server. Create or rotate a key at ${SETUP_URL}.${detail}`
    );
  }

  if (status === 403) {
    return (
      `ArvanCloud denied access while ${lowerFirst(context)} (HTTP 403). ` +
      `The API key may lack the required permission or the account plan may not include this feature. ` +
      `Check the Machine User permissions and the domain's plan in the ArvanCloud panel.${detail}`
    );
  }

  if (status === 404) {
    return (
      `ArvanCloud could not find the requested resource while ${lowerFirst(context)} (HTTP 404). ` +
      `Check the domain, record, or bucket name and that this API key belongs to the account that owns it.${detail}`
    );
  }

  if (status === 429) {
    return (
      `ArvanCloud rate-limited the request while ${lowerFirst(context)} (HTTP 429). ` +
      `Wait a few seconds and try again.${detail}`
    );
  }

  if (status >= 500) {
    const actionNote =
      method === "POST"
        ? " The change may or may not have been applied; check the ArvanCloud panel before retrying."
        : "";
    return (
      `ArvanCloud returned HTTP ${status} while ${lowerFirst(context)}. ` +
      `The service may be temporarily unavailable; try again later.${actionNote}${detail}`
    );
  }

  if (status === 422 || status === 400) {
    return (
      `ArvanCloud rejected the request while ${lowerFirst(context)} (HTTP ${status}). ` +
      `Check the parameters and try again.${detail}`
    );
  }

  return `${context} failed (HTTP ${status}).${detail}`;
}

function networkErrorMessage(input: RequestInput, error: unknown): string {
  const timedOut = error instanceof Error && error.name === "TimeoutError";

  if (input.method === "POST") {
    const reason = timedOut
      ? `${input.context} timed out after 15 seconds.`
      : `${input.context} could not reach ArvanCloud.`;
    return `${reason} The change may or may not have been applied; check the ArvanCloud panel before retrying.`;
  }

  return timedOut
    ? `${input.context} failed: ArvanCloud did not respond within 15 seconds. Try again.`
    : `${input.context} failed: could not reach ArvanCloud. Check your connection and try again.`;
}

function apiMessageDetail(body: Record<string, unknown> | undefined): string {
  if (body === undefined) {
    return "";
  }

  const parts: string[] = [];
  const message = asString(body.message);
  if (message !== undefined) {
    parts.push(message);
  }

  if (Array.isArray(body.errors)) {
    for (const item of body.errors) {
      if (isRecord(item)) {
        const reason = asString(item.reason) ?? asString(item.message);
        if (reason !== undefined) {
          parts.push(reason);
        }
      } else {
        const reason = asString(item);
        if (reason !== undefined) {
          parts.push(reason);
        }
      }
    }
  }

  if (parts.length === 0) {
    return "";
  }

  const safe = sanitizeUntrustedText(parts.join("; ")).slice(0, 300);
  return safe.length > 0 ? ` ArvanCloud said: "${safe}".` : "";
}

function sanitizeUntrustedText(value: string): string {
  let output = "";
  for (const character of value) {
    const code = character.codePointAt(0) ?? 0;
    output += code <= 0x1f || code === 0x7f ? " " : character;
  }
  return output.replace(/\s+/g, " ").trim();
}

function backoff(attempt: number, retryAfter?: string | null): number {
  if (retryAfter !== undefined && retryAfter !== null) {
    const seconds = Number(retryAfter);
    if (Number.isFinite(seconds) && seconds >= 0) {
      return Math.min(seconds * 1000, 5_000);
    }
  }
  return 100 * 2 ** attempt;
}

function sleep(milliseconds: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, milliseconds);
  });
}

function lowerFirst(value: string): string {
  return value.length === 0 ? value : `${value[0]?.toLowerCase() ?? ""}${value.slice(1)}`;
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function asString(value: unknown): string | undefined {
  return typeof value === "string" && value.trim().length > 0 ? value.trim() : undefined;
}

export function asNumber(value: unknown): number | undefined {
  if (typeof value === "number" && Number.isFinite(value)) {
    return value;
  }
  if (typeof value === "string" && value.trim() !== "") {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : undefined;
  }
  return undefined;
}

export function asBoolean(value: unknown): boolean | null {
  return typeof value === "boolean" ? value : null;
}
