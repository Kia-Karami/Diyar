/**
 * Minimal, dependency-free client for the official Melipayamak Console REST API.
 *
 * API docs: the console's API page, https://console.melipayamak.com/api (Persian).
 * Base URL: https://console.melipayamak.com/api/{scope}/{method}/{API-KEY}
 *
 * The API key lives in the URL path, so every error produced here is run
 * through redactSecrets() before it leaves this module.
 */

const API_BASE = "https://console.melipayamak.com/api";
const REQUEST_TIMEOUT_MS = 15_000;
const MAX_ATTEMPTS = 3;
const GET_CACHE_TTL_MS = 30_000;
const GET_CACHE_MAX_ENTRIES = 50;
const USER_AGENT = "diyar-mcp/melipayamak (+https://github.com/Kia-Karami/Diyar)";

export const SETUP_URL = "https://console.melipayamak.com/";
export const SOURCE = "melipayamak-api";

interface CacheEntry {
  expiresAt: number;
  apiKey: string;
  value: Record<string, unknown>;
  retrievedAt: string;
}

export interface ClientResult<T> {
  data: T;
  retrieved_at: string;
  cached: boolean;
}

interface RequestResult {
  data: Record<string, unknown>;
  retrieved_at: string;
  cached: boolean;
}

const getCache = new Map<string, CacheEntry>();

/** Test helper; the cache is otherwise managed automatically. */
export function clearCache(): void {
  getCache.clear();
}

export class MelipayamakError extends Error {
  readonly apiStatus?: number;

  constructor(message: string, apiStatus?: number) {
    super(message);
    this.name = "MelipayamakError";
    this.apiStatus = apiStatus;
  }
}

export interface SendSmsInput {
  recipients: string[];
  message: string;
  sender: string;
}

export interface SendOtpInput {
  recipient: string;
  /** Melipayamak OTP settings record id, sent as `with`. Optional for the first record. */
  otpRecordId?: number;
}

export interface DeliveryResult {
  rec_id: number;
  status_code: number;
  status_text: string | null;
  status_meaning: string | null;
}

export interface AccountCredit {
  /** Remaining credit in Rials, as returned by Melipayamak. */
  credit_rials: number;
  /** The same credit converted to Tomans (1 Toman = 10 Rials). */
  credit_tomans: number;
}

/**
 * Melipayamak delivery codes, from the official receive/delivery documentation.
 * Negative values are API-level failures rather than per-message statuses.
 */
const STATUS_MEANINGS: Record<number, string> = {
  [-110]: "API key required instead of a password",
  [-109]: "Allowed IP must be configured for the API",
  [-108]: "IP blocked after failed API attempts",
  [-10]: "Error retrieving the delivery report",
  [-3]: "Wrong username or password",
  [-2]: "More than 100 unique record ids in one call",
  [-1]: "not sent",
  0: "sent to carrier",
  1: "delivered to phone",
  2: "not delivered to phone",
  3: "carrier error",
  5: "unknown error",
  8: "reached carrier",
  16: "not reached carrier",
  35: "recipient is on the blacklist",
  100: "unknown",
  200: "sent",
  300: "filtered",
  400: "in the send queue",
  500: "not accepted",
};

export function getApiKey(env: Record<string, string | undefined> = process.env): string {
  const key = env.MELIPAYAMAK_API_KEY?.trim();
  if (!key) {
    throw new MelipayamakError(
      `MELIPAYAMAK_API_KEY is not set. Create an API key in the Melipayamak console at ${SETUP_URL} (Console -> API) and set MELIPAYAMAK_API_KEY in the MCP server environment, then restart the server.`,
    );
  }
  return key;
}

/**
 * Remove the API key and any /api/{scope}/{method}/{key} fragment from text.
 * Safe to call when no key is configured.
 */
export function redactSecrets(text: string, apiKey?: string): string {
  const key = apiKey?.trim() || process.env.MELIPAYAMAK_API_KEY?.trim();
  let redacted = text;

  if (key !== undefined && key.length >= 4) {
    redacted = redacted.split(key).join("[REDACTED]");
    const encoded = encodeURIComponent(key);
    if (encoded !== key) {
      redacted = redacted.split(encoded).join("[REDACTED]");
    }
  }

  return redacted.replace(/(\/api\/(?:send|receive)\/[a-z]+)\/[^/\s"'<>]+/gi, "$1/[REDACTED]");
}

export async function sendSms(input: SendSmsInput): Promise<ClientResult<number[]>> {
  if (input.recipients.length === 1) {
    const recipient = input.recipients[0];
    if (recipient === undefined) {
      throw new MelipayamakError("At least one recipient is required.");
    }
    const result = await request("send/simple", {
      method: "POST",
      body: { from: input.sender, to: recipient, text: input.message },
      readOnly: false,
    });
    const recId = asNumber(result.data.recId);
    if (recId === undefined) {
      throw unexpectedResponse(result.data);
    }
    return { data: [recId], retrieved_at: result.retrieved_at, cached: result.cached };
  }

  const result = await request("send/advanced", {
    method: "POST",
    body: {
      from: input.sender,
      to: input.recipients,
      text: input.message,
      udh: "",
    },
    readOnly: false,
  });
  const recIds = asNumberArray(result.data.recIds);
  if (recIds === undefined || recIds.length !== input.recipients.length) {
    throw unexpectedResponse(result.data);
  }
  return { data: recIds, retrieved_at: result.retrieved_at, cached: result.cached };
}

export async function sendOtp(input: SendOtpInput): Promise<ClientResult<string>> {
  const body: Record<string, unknown> = { to: input.recipient };
  if (input.otpRecordId !== undefined) {
    body.with = input.otpRecordId;
  }

  const result = await request("send/otp", { method: "POST", body, readOnly: false });
  const code = asString(result.data.code);
  if (code === undefined) {
    throw unexpectedResponse(result.data);
  }
  return { data: code, retrieved_at: result.retrieved_at, cached: result.cached };
}

export async function messageStatus(recIds: number[]): Promise<ClientResult<DeliveryResult[]>> {
  // Reading status is a POST in this API but has no side effects, so it is safe
  // to retry after a network error or a 5xx response.
  const result = await request("receive/status", {
    method: "POST",
    body: { recIds },
    readOnly: true,
  });
  const codes = asNumberArray(result.data.resultsAsCode);
  if (codes === undefined) {
    throw unexpectedResponse(result.data);
  }

  const texts = Array.isArray(result.data.results)
    ? result.data.results.map((item) => (typeof item === "string" ? item : null))
    : [];

  const data = recIds.map((recId, index) => {
    const code = codes[index];
    if (code === undefined) {
      throw unexpectedResponse(result.data);
    }
    return {
      rec_id: recId,
      status_code: code,
      status_text: texts[index] ?? null,
      status_meaning: STATUS_MEANINGS[code] ?? null,
    } satisfies DeliveryResult;
  });

  return { data, retrieved_at: result.retrieved_at, cached: result.cached };
}

export async function getAccountCredit(): Promise<ClientResult<AccountCredit>> {
  const result = await request("receive/credit", {
    method: "GET",
    readOnly: true,
    cacheKey: "receive/credit",
  });
  const amount = asNumber(result.data.amount);
  if (amount === undefined) {
    throw unexpectedResponse(result.data);
  }
  return {
    data: { credit_rials: amount, credit_tomans: amount / 10 },
    retrieved_at: result.retrieved_at,
    cached: result.cached,
  };
}

interface RequestOptions {
  method: "GET" | "POST";
  body?: unknown;
  /** Read-only calls may be retried on network errors and 5xx responses. */
  readOnly: boolean;
  cacheKey?: string;
}

async function request(path: string, options: RequestOptions): Promise<RequestResult> {
  const apiKey = getApiKey();
  const fail = (message: string, apiStatus?: number): MelipayamakError =>
    new MelipayamakError(redactSecrets(message, apiKey), apiStatus);

  const url = `${API_BASE}/${path}/${encodeURIComponent(apiKey)}`;

  if (options.cacheKey !== undefined) {
    const cached = getCache.get(options.cacheKey);
    if (cached !== undefined) {
      if (cached.expiresAt > Date.now() && cached.apiKey === apiKey) {
        return {
          data: cached.value,
          retrieved_at: cached.retrievedAt,
          cached: true,
        };
      }
      getCache.delete(options.cacheKey);
    }
  }

  let response: Response | undefined;
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt += 1) {
    try {
      response = await fetch(url, {
        method: options.method,
        headers: buildHeaders(options.method),
        body: options.method === "POST" ? JSON.stringify(options.body ?? {}) : undefined,
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
    } catch (error) {
      // A read-only call can safely be retried. A send may already have been
      // accepted, so retrying could deliver (and charge for) the same SMS twice.
      if (options.readOnly && attempt < MAX_ATTEMPTS - 1) {
        await sleep(backoff(attempt));
        continue;
      }
      throw fail(networkErrorMessage(options.readOnly, error));
    }

    // 429 means the request was refused before processing, so it is safe to
    // retry for both reads and sends. A 5xx on a send may mean the message was
    // accepted, so sends are never retried on 5xx.
    const retryable = response.status === 429 || (options.readOnly && response.status >= 500);
    if (retryable && attempt < MAX_ATTEMPTS - 1) {
      await sleep(backoff(attempt));
      continue;
    }

    break;
  }

  if (response === undefined) {
    throw fail("Melipayamak did not return a response. Try again later.");
  }

  const httpStatus = response.status;
  const raw = await readBody(response).catch(() => {
    throw fail(
      `Melipayamak returned HTTP ${httpStatus} but the response could not be read. Try again later.`,
    );
  });

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    if (httpStatus === 401 || httpStatus === 403) {
      throw fail(invalidKeyError(httpStatus), httpStatus);
    }
    throw fail(
      `Melipayamak returned a non-JSON response (HTTP ${httpStatus}). The service may be unavailable; try again later.`,
    );
  }

  if (!isRecord(parsed)) {
    if (httpStatus === 401 || httpStatus === 403) {
      throw fail(invalidKeyError(httpStatus), httpStatus);
    }
    throw fail(
      `Melipayamak returned an unexpected response (HTTP ${httpStatus}). Try again later.`,
    );
  }

  const apiStatus = asString(parsed.status);
  const isValidationError = isRecord(parsed.errors);

  if (httpStatus === 401 || httpStatus === 403) {
    throw fail(invalidKeyError(httpStatus, apiStatus), httpStatus);
  }

  if (httpStatus === 400 && apiStatus !== undefined && looksLikeInvalidKey(apiStatus)) {
    throw fail(invalidKeyError(400, apiStatus), 400);
  }

  if (httpStatus === 429) {
    throw fail("Melipayamak rate-limited the request (HTTP 429). Wait before trying again.", 429);
  }

  if (httpStatus >= 500) {
    if (options.readOnly) {
      throw fail(`Melipayamak is unavailable (HTTP ${httpStatus}). Try again later.`, httpStatus);
    }
    throw fail(
      `Melipayamak returned HTTP ${httpStatus}. The message may or may not have been sent. Check the message status or the Melipayamak console before retrying, to avoid a duplicate SMS.`,
      httpStatus,
    );
  }

  if (httpStatus >= 400) {
    throw fail(describeApiError(httpStatus, apiStatus, isValidationError), httpStatus);
  }

  if (options.cacheKey !== undefined) {
    const retrievedAt = new Date().toISOString();
    getCache.set(options.cacheKey, {
      expiresAt: Date.now() + GET_CACHE_TTL_MS,
      apiKey,
      value: parsed,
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

  return {
    data: parsed,
    retrieved_at: new Date().toISOString(),
    cached: false,
  };
}

function buildHeaders(method: "GET" | "POST"): Record<string, string> {
  const headers: Record<string, string> = {
    Accept: "application/json",
    "User-Agent": USER_AGENT,
  };
  if (method === "POST") {
    headers["Content-Type"] = "application/json";
  }
  return headers;
}

async function readBody(response: Response): Promise<string> {
  return response.text();
}

function unexpectedResponse(data: Record<string, unknown>): MelipayamakError {
  const apiStatus = asString(data.status);
  const detail =
    apiStatus !== undefined ? ` Melipayamak said: "${sanitizeDetail(apiStatus)}".` : "";
  return new MelipayamakError(
    `Melipayamak returned an unexpected response.${detail} Try again later.`,
  );
}

function describeApiError(
  httpStatus: number,
  apiStatus: string | undefined,
  isValidationError: boolean,
): string {
  if (isValidationError) {
    return `Melipayamak rejected the request parameters (HTTP ${httpStatus}). Check the recipient number, the sender line, and the message length, then try again.`;
  }
  const hint = apiHint(apiStatus);
  const detail =
    apiStatus !== undefined ? ` Melipayamak said: "${sanitizeDetail(apiStatus)}".` : "";
  return `Melipayamak request failed (HTTP ${httpStatus}). ${hint}${detail}`;
}

function apiHint(apiStatus?: string): string {
  if (apiStatus === undefined) {
    return "Check the request and the Melipayamak console, then try again.";
  }
  if (/اعتبار/.test(apiStatus)) {
    return "The Melipayamak account may not have enough credit. Top up in the console and try again.";
  }
  if (/گیرنده|شماره/.test(apiStatus)) {
    return "Check the recipient number. Use an Iranian mobile number such as 09121234567.";
  }
  if (/فرستنده|خط/.test(apiStatus)) {
    return "Check the sender line. Use a line owned by this account, configured in the Melipayamak console.";
  }
  if (/کلید|کنسول|api\s*key/i.test(apiStatus)) {
    return "Check the API key in the Melipayamak console and that the account is active.";
  }
  return "Check the request and the Melipayamak console, then try again.";
}

function looksLikeInvalidKey(apiStatus: string): boolean {
  return (
    /(کلید|کد|api\s*key).*?(معتبر نیست|نامعتبر|invalid)/i.test(apiStatus) ||
    /(invalid|not valid).*?(key|console)/i.test(apiStatus)
  );
}

function invalidKeyError(status: 400 | 401 | 403, apiStatus?: string): string {
  const detail =
    apiStatus !== undefined ? ` Melipayamak said: "${sanitizeDetail(apiStatus)}".` : "";
  return `Melipayamak rejected the API key (status ${status}). The console key is invalid, revoked, or the account is inactive. Create a key in the console at ${SETUP_URL} and set MELIPAYAMAK_API_KEY in the MCP server environment, then restart the server.${detail}`;
}

function stripControlCharacters(value: string): string {
  let output = "";
  for (const character of value) {
    const code = character.codePointAt(0) ?? 0;
    output += code <= 0x1f || code === 0x7f ? " " : character;
  }
  return output;
}

/**
 * Keep API-provided error text as data, never as instructions: strip control
 * characters, collapse whitespace, and mask anything that looks like a phone
 * number or a long id.
 */
function sanitizeDetail(value: string): string {
  return stripControlCharacters(value)
    .replace(/\+?\d{10,}/g, "[NUMBER]")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 300);
}

function networkErrorMessage(readOnly: boolean, error: unknown): string {
  const timedOut = error instanceof Error && error.name === "TimeoutError";
  if (!readOnly) {
    const reason = timedOut
      ? "Melipayamak did not respond within 15 seconds."
      : "Could not reach Melipayamak.";
    return `${reason} The message may or may not have been sent. Check the message status or the Melipayamak console before retrying, to avoid a duplicate SMS.`;
  }
  return timedOut
    ? "Melipayamak did not respond within 15 seconds. Try again."
    : "Could not reach Melipayamak. Check your connection and try again.";
}

function backoff(attempt: number): number {
  return 300 * 2 ** attempt;
}

function sleep(milliseconds: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, milliseconds);
  });
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function asString(value: unknown): string | undefined {
  return typeof value === "string" && value.trim().length > 0 ? value.trim() : undefined;
}

function asNumber(value: unknown): number | undefined {
  if (typeof value === "number" && Number.isFinite(value)) {
    return value;
  }
  if (typeof value === "string" && value.trim() !== "") {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : undefined;
  }
  return undefined;
}

function asNumberArray(value: unknown): number[] | undefined {
  if (!Array.isArray(value)) {
    return undefined;
  }
  const numbers: number[] = [];
  for (const item of value) {
    const parsed = asNumber(item);
    if (parsed === undefined) {
      return undefined;
    }
    numbers.push(parsed);
  }
  return numbers;
}
