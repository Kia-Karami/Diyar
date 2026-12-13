/**
 * HTTP client for the public Neshan API (https://platform.neshan.org/).
 *
 * Rules:
 * - native fetch only, no dependencies
 * - Api-Key header, never placed in a URL or a log line
 * - 15 s timeout, retry 429 and 5xx twice with backoff
 * - successful GET responses cached in memory for 60 s
 */

const BASE_URL = "https://api.neshan.org";
const USER_AGENT = "diyar-mcp/neshan (+https://github.com/Kia-Karami/Diyar)";
const CACHE_TTL_MS = 60_000;
const TIMEOUT_MS = 15_000;
const MAX_RETRIES = 2;
const RETRY_DELAYS_MS = [200, 500];

export class NeshanError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "NeshanError";
  }
}

export interface ApiResponse<T> {
  data: T;
  endpoint: string;
  retrieved_at: string;
  cached: boolean;
}

type ParamValue = string | number | boolean | undefined;

interface CacheEntry {
  expiresAt: number;
  retrievedAt: string;
  data: unknown;
}

const cache = new Map<string, CacheEntry>();

/** Visible for tests; the cache is process-local and intentionally small. */
export function clearCache(): void {
  cache.clear();
}

/**
 * Read the API key at call time so a missing key produces an actionable tool
 * error instead of crashing the server at startup.
 */
export function requireApiKey(): string {
  const key = process.env.NESHAN_API_KEY?.trim();
  if (key === undefined || key === "") {
    throw new NeshanError(
      "NESHAN_API_KEY is not set. Create a Neshan API key at https://platform.neshan.org/ and set NESHAN_API_KEY in the MCP server's environment.",
    );
  }
  return key;
}

function buildQuery(params: Record<string, ParamValue>): string {
  const search = new URLSearchParams();
  for (const name of Object.keys(params).sort()) {
    const value = params[name];
    if (value !== undefined) {
      search.set(name, String(value));
    }
  }
  return search.toString();
}

function cloneJson(value: unknown): unknown {
  const text = JSON.stringify(value);
  return text === undefined ? null : (JSON.parse(text) as unknown);
}

function sleep(milliseconds: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, milliseconds);
  });
}

function retryAfterMs(response: Response): number | null {
  const header = response.headers.get("retry-after");
  if (header === null) {
    return null;
  }
  const seconds = Number(header);
  if (!Number.isFinite(seconds) || seconds < 0) {
    return null;
  }
  return Math.min(seconds * 1000, 5000);
}

function extractMessage(body: unknown, raw: string): string {
  if (body !== null && typeof body === "object") {
    const record = body as Record<string, unknown>;
    const parts: string[] = [];
    for (const field of ["message", "error", "status"]) {
      const value = record[field];
      if (typeof value === "string" && value.trim() !== "") {
        parts.push(value.trim());
      }
    }
    if (parts.length > 0) {
      return parts.join(" / ");
    }
  }
  const text = raw.trim();
  return text === "" ? "" : text.slice(0, 300);
}

function describeHttpError(status: number, body: unknown, raw: string, path: string): NeshanError {
  const detail = extractMessage(body, raw);
  const suffix = detail === "" ? "" : ` Neshan said: ${detail}`;

  switch (status) {
    case 400:
      return new NeshanError(
        `Neshan rejected the request as invalid (HTTP 400 INVALID_ARGUMENT).${suffix} Check the address or coordinates and try again.`,
      );
    case 401:
    case 403:
      return new NeshanError(
        `Neshan refused the request (HTTP ${status}).${suffix} Check that NESHAN_API_KEY is active and allowed to call ${path} at https://platform.neshan.org/.`,
      );
    case 429:
      return new NeshanError(
        `Neshan rate limit reached (HTTP 429).${suffix} Wait about a minute, then retry.`,
      );
    case 470:
      return new NeshanError(
        `Neshan could not parse the coordinates (HTTP 470 CoordinateParseError).${suffix} Use decimal "lat,lng" values within valid ranges.`,
      );
    case 480:
      return new NeshanError(
        `Neshan rejected the API key (HTTP 480 KeyNotFound).${suffix} Check NESHAN_API_KEY and create or rotate a key at https://platform.neshan.org/.`,
      );
    case 481:
      return new NeshanError(
        `Neshan monthly quota is exhausted (HTTP 481 LimitExceeded).${suffix} Raise the plan or wait for the quota to reset at https://platform.neshan.org/.`,
      );
    case 482:
      return new NeshanError(
        `Neshan per-minute rate limit exceeded (HTTP 482 RateExceeded).${suffix} Wait about a minute, then retry.`,
      );
    case 483:
      return new NeshanError(
        `Neshan API key does not match this service (HTTP 483 ApiKeyTypeError).${suffix} Use a key enabled for ${path} at https://platform.neshan.org/.`,
      );
    case 484:
      return new NeshanError(
        `Neshan API key is not allowed by its scope or IP allow-list (HTTP 484 ApiWhiteListError).${suffix} Check the key settings at https://platform.neshan.org/.`,
      );
    case 485:
      return new NeshanError(
        `This service is not enabled for the API key (HTTP 485 ApiServiceListError).${suffix} Enable ${path} for the key at https://platform.neshan.org/.`,
      );
    case 500:
      return new NeshanError(
        `Neshan had a server error (HTTP 500 GenericError).${suffix} Retry later.`,
      );
    default:
      return new NeshanError(
        `Neshan returned HTTP ${status}.${suffix} Check the request and the Neshan service status, then retry.`,
      );
  }
}

/**
 * GET a Neshan endpoint and return parsed JSON with retrieval metadata.
 * The API key is sent only in the Api-Key header.
 */
export async function fetchJson<T>(
  path: string,
  params: Record<string, ParamValue>,
  apiKey: string,
): Promise<ApiResponse<T>> {
  const query = buildQuery(params);
  const cacheKey = `${path}?${query}`;

  const cachedEntry = cache.get(cacheKey);
  if (cachedEntry !== undefined) {
    if (cachedEntry.expiresAt > Date.now()) {
      return {
        data: cloneJson(cachedEntry.data) as T,
        endpoint: `${BASE_URL}${path}`,
        retrieved_at: cachedEntry.retrievedAt,
        cached: true,
      };
    }
    cache.delete(cacheKey);
  }

  const url = `${BASE_URL}${path}${query === "" ? "" : `?${query}`}`;
  const headers = {
    "Api-Key": apiKey,
    Accept: "application/json",
    "User-Agent": USER_AGENT,
  };

  let lastError: NeshanError | null = null;

  for (let attempt = 0; attempt <= MAX_RETRIES; attempt += 1) {
    let response: Response;
    try {
      response = await fetch(url, {
        method: "GET",
        headers,
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch (error) {
      const name = error instanceof Error ? error.name : "";
      if (name === "TimeoutError" || name === "AbortError") {
        throw new NeshanError(
          `Neshan did not respond within 15 seconds (${path}). Check your network and retry.`,
        );
      }
      throw new NeshanError(
        `Could not reach Neshan (${path}): ${error instanceof Error ? error.message : String(error)}. Check your network and retry.`,
      );
    }

    const raw = await response.text();
    let body: unknown = null;
    let parsed = false;
    if (raw !== "") {
      try {
        body = JSON.parse(raw);
        parsed = true;
      } catch {
        parsed = false;
      }
    }

    if (response.ok) {
      if (!parsed) {
        throw new NeshanError(
          `Neshan returned malformed JSON for ${path} (HTTP ${response.status}). Retry; if it keeps happening the service is unhealthy.`,
        );
      }
      const retrievedAt = new Date().toISOString();
      cache.set(cacheKey, {
        expiresAt: Date.now() + CACHE_TTL_MS,
        retrievedAt,
        data: body,
      });
      return {
        data: body as T,
        endpoint: `${BASE_URL}${path}`,
        retrieved_at: retrievedAt,
        cached: false,
      };
    }

    if (attempt < MAX_RETRIES && (response.status === 429 || response.status >= 500)) {
      const headerDelay = retryAfterMs(response);
      const backoff = RETRY_DELAYS_MS[attempt] ?? 1000;
      await sleep(headerDelay === null ? backoff : Math.max(backoff, headerDelay));
      continue;
    }

    lastError = describeHttpError(response.status, body, raw, path);
    break;
  }

  throw lastError ?? new NeshanError(`Neshan request to ${path} failed. Retry later.`);
}
