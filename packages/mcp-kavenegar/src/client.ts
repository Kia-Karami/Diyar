/**
 * Minimal, dependency-free client for the official Kavenegar REST API.
 *
 * API docs: https://kavenegar.com/rest.html
 * Base URL: https://api.kavenegar.com/v1/{API-KEY}/{scope}/{method}.json
 *
 * The API key lives in the URL path, so every error produced here is run
 * through redactSecrets() before it leaves this module.
 */

const API_BASE = "https://api.kavenegar.com/v1";
const REQUEST_TIMEOUT_MS = 15_000;
const MAX_ATTEMPTS = 3;
const GET_CACHE_TTL_MS = 30_000;
const GET_CACHE_MAX_ENTRIES = 50;
const USER_AGENT = "diyar-mcp/kavenegar (+https://github.com/Kia-Karami/Diyar)";

export const SETUP_URL = "https://console.kavenegar.com/";
export const SOURCE = "kavenegar-api";

interface CacheEntry {
  expiresAt: number;
  apiKey: string;
  value: Record<string, unknown>;
  retrievedAt: string;
}

interface ApiEnvelopeResult {
  envelope: Record<string, unknown>;
  retrieved_at: string;
  cached: boolean;
}

export interface ClientResult<T> {
  data: T;
  retrieved_at: string;
  cached: boolean;
}

const getCache = new Map<string, CacheEntry>();

/** Test helper; the cache is otherwise managed automatically. */
export function clearCache(): void {
  getCache.clear();
}

export class KavenegarError extends Error {
  readonly apiStatus?: number;

  constructor(message: string, apiStatus?: number) {
    super(message);
    this.name = "KavenegarError";
    this.apiStatus = apiStatus;
  }
}

export interface KavenegarMessage {
  message_id: number | string | null;
  status: number | null;
  status_text: string | null;
  status_meaning: string | null;
  sender: string | null;
  receptor: string | null;
  /** Kavenegar's Unix timestamp (seconds) for the message, when returned. */
  date: number | null;
  date_iso: string | null;
  /** Cost in Rials, when Kavenegar returns it. */
  cost: number | null;
}

export interface KavenegarAccountInfo {
  /** Remaining account credit in Rials, as returned by Kavenegar. */
  remaining_credit_rials: number | null;
  /** The same credit converted to Tomans (1 Toman = 10 Rials). */
  remaining_credit_tomans: number | null;
  expires_at: string | null;
  account_type: string | null;
}

export interface SendSmsInput {
  receptors: string[];
  message: string;
  sender?: string;
}

export interface SendOtpInput {
  receptor: string;
  token: string;
  template: string;
  type?: "sms" | "call";
}

type HttpMethod = "GET" | "POST";
type QueryValue = string | number | undefined;

const STATUS_MEANINGS: Record<number, string> = {
  1: "queued",
  2: "scheduled",
  4: "sent to carrier",
  5: "sent to carrier",
  6: "failed at the carrier",
  10: "delivered",
  11: "undelivered",
  13: "cancelled by sender",
  14: "blocked by recipient",
  100: "invalid or unknown message id",
};

const API_ERROR_HINTS: Record<number, string> = {
  400: "Some required parameters were missing.",
  401: "The API key is invalid or the account is inactive. Set a valid KAVENEGAR_API_KEY in the MCP server environment and restart the server.",
  402: "Kavenegar could not complete the operation. Check the account and the request, then try again.",
  403: "The API key is invalid. Set a valid KAVENEGAR_API_KEY in the MCP server environment and restart the server.",
  404: "Kavenegar does not recognise this API method.",
  405: "Kavenegar rejected the HTTP method. This is a bug in the MCP server.",
  406: "A required parameter was empty.",
  407: "Kavenegar denied access. Check the IP restrictions in the Kavenegar panel.",
  409: "Kavenegar is busy. Try again in a moment.",
  411: "Kavenegar rejected the recipient number. Use a valid Iranian mobile number such as 09121234567.",
  412: "Kavenegar rejected the sender line. Use a line owned by this account, or unset KAVENEGAR_SENDER.",
  413: "The message is empty or longer than Kavenegar allows.",
  414: "Too many records in one request. Send fewer recipients or message ids.",
  416: "The source IP does not match the Kavenegar security settings.",
  417: "The send date is invalid.",
  418: "The Kavenegar account does not have enough credit. Top up the account and try again.",
  419: "The message, recipient, and sender arrays must be the same length.",
  420: "Sending links in SMS is restricted for this account.",
  422: "Kavenegar could not process the data because it contains an unsuitable character.",
  424: "The OTP template was not found or is not approved. Check the template name in the Kavenegar panel.",
  426: "This method needs Kavenegar's advanced service. Enable it in the Kavenegar panel.",
  427: "This sender line needs an access level configured in the Kavenegar panel.",
  428: "A voice-call OTP requires a numeric token.",
  429: "Kavenegar has restricted this IP. Wait and try again, or check the account's IP restrictions.",
  431: "The OTP token format is invalid. Remove spaces, line breaks, and underscores.",
  432: "The template does not contain the %token placeholder. Fix the template in the Kavenegar panel.",
  451: "This IP has hit Kavenegar's rate limit. Wait before trying again.",
  501: "This test account can only send to the account owner's number.",
};

export function getApiKey(env: Record<string, string | undefined> = process.env): string {
  const key = env.KAVENEGAR_API_KEY?.trim();
  if (!key) {
    throw new KavenegarError(
      `KAVENEGAR_API_KEY is not set. Create an API key at ${SETUP_URL} and set KAVENEGAR_API_KEY in the MCP server environment, then restart the server.`,
    );
  }
  return key;
}

/**
 * Remove the API key and any /v1/{key}/ path fragment from text.
 * Safe to call when no key is configured.
 */
export function redactSecrets(text: string, apiKey?: string): string {
  const key = apiKey?.trim() || process.env.KAVENEGAR_API_KEY?.trim();
  let redacted = text;

  if (key !== undefined && key.length >= 4) {
    redacted = redacted.split(key).join("[REDACTED]");
    const encoded = encodeURIComponent(key);
    if (encoded !== key) {
      redacted = redacted.split(encoded).join("[REDACTED]");
    }
  }

  return redacted.replace(/\/v1\/[^/\s"'<>]+/g, "/v1/[REDACTED]");
}

export async function sendSms(input: SendSmsInput): Promise<ClientResult<KavenegarMessage[]>> {
  const result = await request(
    "sms/send.json",
    {
      receptor: input.receptors.join(","),
      message: input.message,
      sender: input.sender,
    },
    "POST",
  );
  return {
    data: parseMessageEntries(result.envelope.entries),
    retrieved_at: result.retrieved_at,
    cached: result.cached,
  };
}

export async function sendOtp(input: SendOtpInput): Promise<ClientResult<KavenegarMessage[]>> {
  const result = await request(
    "verify/lookup.json",
    {
      receptor: input.receptor,
      token: input.token,
      template: input.template,
      type: input.type ?? "sms",
    },
    "POST",
  );
  return {
    data: parseMessageEntries(result.envelope.entries),
    retrieved_at: result.retrieved_at,
    cached: result.cached,
  };
}

export async function messageStatus(
  messageIds: Array<string | number>,
): Promise<ClientResult<KavenegarMessage[]>> {
  const result = await request("sms/status.json", { messageid: messageIds.join(",") }, "GET");
  return {
    data: parseMessageEntries(result.envelope.entries),
    retrieved_at: result.retrieved_at,
    cached: result.cached,
  };
}

export async function getAccountInfo(): Promise<ClientResult<KavenegarAccountInfo>> {
  const result = await request("account/info.json", {}, "GET");
  if (!isRecord(result.envelope.entries)) {
    throw new KavenegarError("Kavenegar returned an unexpected account response. Try again later.");
  }

  const credits = asNumber(result.envelope.entries.remaincredit);
  const expires = asNumber(result.envelope.entries.expiredate);

  return {
    data: {
      remaining_credit_rials: credits ?? null,
      remaining_credit_tomans: credits !== undefined ? credits / 10 : null,
      expires_at: expires !== undefined ? toIso(expires) : null,
      account_type: asString(result.envelope.entries.type) ?? null,
    },
    retrieved_at: result.retrieved_at,
    cached: result.cached,
  };
}

async function request(
  path: string,
  params: Record<string, QueryValue>,
  method: HttpMethod,
): Promise<ApiEnvelopeResult> {
  const apiKey = getApiKey();
  const fail = (message: string, apiStatus?: number): KavenegarError =>
    new KavenegarError(redactSecrets(message, apiKey), apiStatus);

  const url = new URL(`${API_BASE}/${encodeURIComponent(apiKey)}/${path}`);
  const form = new URLSearchParams();
  for (const [name, value] of Object.entries(params)) {
    if (value !== undefined && value !== "") {
      form.set(name, String(value));
    }
  }

  let requestUrl = url.toString();
  if (method === "GET") {
    for (const [name, value] of form) {
      url.searchParams.set(name, value);
    }
    requestUrl = url.toString();
  }

  // Short-lived cache for read-only GETs. The key is not part of the cache
  // key; the entry records which key produced it and is ignored after a change.
  const cacheKey = method === "GET" ? `${path}?${form.toString()}` : undefined;
  if (cacheKey !== undefined) {
    const cached = getCache.get(cacheKey);
    if (cached !== undefined) {
      if (cached.expiresAt > Date.now() && cached.apiKey === apiKey) {
        return {
          envelope: cached.value,
          retrieved_at: cached.retrievedAt,
          cached: true,
        };
      }
      getCache.delete(cacheKey);
    }
  }

  let response: Response | undefined;
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt += 1) {
    try {
      response = await fetch(requestUrl, {
        method,
        headers: buildHeaders(method),
        body: method === "POST" ? form.toString() : undefined,
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
    } catch (error) {
      // A GET can safely be retried. A POST may already have sent an SMS, so
      // retrying could deliver (and charge for) the same message twice.
      if (method === "GET" && attempt < MAX_ATTEMPTS - 1) {
        await sleep(backoff(attempt));
        continue;
      }
      throw fail(networkErrorMessage(method, error));
    }

    const retryable = response.status === 429 || (method === "GET" && response.status >= 500);
    if (retryable && attempt < MAX_ATTEMPTS - 1) {
      await sleep(backoff(attempt));
      continue;
    }

    break;
  }

  if (response === undefined) {
    throw fail("Kavenegar did not return a response. Try again later.");
  }

  const httpStatus = response.status;
  const raw = await readBody(response).catch(() => {
    throw fail(
      `Kavenegar returned HTTP ${httpStatus} but the response could not be read. Try again later.`,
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
      `Kavenegar returned a non-JSON response (HTTP ${httpStatus}). The service may be unavailable; try again later.`,
    );
  }

  if (!isRecord(parsed)) {
    if (httpStatus === 401 || httpStatus === 403) {
      throw fail(invalidKeyError(httpStatus), httpStatus);
    }
    throw fail(`Kavenegar returned an unexpected response (HTTP ${httpStatus}). Try again later.`);
  }

  const returned = isRecord(parsed.return) ? parsed.return : undefined;
  const apiStatus = asNumber(returned?.status);
  const apiMessage = asString(returned?.message);

  if (httpStatus === 401 || apiStatus === 401) {
    throw fail(invalidKeyError(401, apiMessage), 401);
  }

  if (httpStatus === 403 || apiStatus === 403) {
    throw fail(invalidKeyError(403, apiMessage), 403);
  }

  if (apiStatus !== undefined && apiStatus !== 200) {
    throw fail(describeApiError(apiStatus, apiMessage), apiStatus);
  }

  if (httpStatus >= 400) {
    throw fail(describeApiError(httpStatus, apiMessage), httpStatus);
  }

  if (apiStatus !== 200) {
    throw fail(
      `Kavenegar returned an unexpected response (HTTP ${httpStatus}, missing return.status). Try again later.`,
    );
  }

  if (cacheKey !== undefined) {
    const retrievedAt = new Date().toISOString();
    getCache.set(cacheKey, {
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
    return { envelope: parsed, retrieved_at: retrievedAt, cached: false };
  }

  return {
    envelope: parsed,
    retrieved_at: new Date().toISOString(),
    cached: false,
  };
}

function buildHeaders(method: HttpMethod): Record<string, string> {
  const headers: Record<string, string> = {
    Accept: "application/json",
    "User-Agent": USER_AGENT,
  };
  if (method === "POST") {
    headers["Content-Type"] = "application/x-www-form-urlencoded";
  }
  return headers;
}

async function readBody(response: Response): Promise<string> {
  return response.text();
}

function parseMessageEntries(entries: unknown): KavenegarMessage[] {
  if (!Array.isArray(entries)) {
    throw new KavenegarError(
      "Kavenegar returned an unexpected response: expected a list of messages. Try again later.",
    );
  }

  return entries.map((entry) => {
    const record = isRecord(entry) ? entry : {};
    const status = asNumber(record.status);
    const date = asNumber(record.date);

    return {
      message_id: asId(record.messageid),
      status: status ?? null,
      status_text: asString(record.statustext) ?? null,
      status_meaning: status !== undefined ? (STATUS_MEANINGS[status] ?? null) : null,
      sender: asString(record.sender) ?? null,
      receptor: asString(record.receptor) ?? null,
      date: date ?? null,
      date_iso: date !== undefined ? (toIso(date) ?? null) : null,
      cost: asNumber(record.cost) ?? null,
    };
  });
}

function describeApiError(code: number, apiMessage?: string): string {
  const hint =
    API_ERROR_HINTS[code] ?? "Check the request and the Kavenegar account, then try again.";
  return `Kavenegar request failed (status ${code}). ${hint}${apiMessageDetail(apiMessage)}`;
}

function invalidKeyError(status: 401 | 403, apiMessage?: string): string {
  const reason = status === 401 ? "is invalid or the account is inactive" : "is invalid";
  return `Kavenegar rejected the API key (status ${status}). The API key ${reason}. Set a valid KAVENEGAR_API_KEY in the MCP server environment and restart the server.${apiMessageDetail(apiMessage)}`;
}

function stripControlCharacters(value: string): string {
  let output = "";
  for (const character of value) {
    const code = character.codePointAt(0) ?? 0;
    output += code <= 0x1f || code === 0x7f ? " " : character;
  }
  return output;
}

function apiMessageDetail(apiMessage?: string): string {
  if (apiMessage === undefined) {
    return "";
  }
  const safeMessage = stripControlCharacters(apiMessage).replace(/\s+/g, " ").trim().slice(0, 300);
  return safeMessage.length > 0 ? ` Kavenegar said: "${safeMessage}".` : "";
}

function networkErrorMessage(method: HttpMethod, error: unknown): string {
  const timedOut = error instanceof Error && error.name === "TimeoutError";
  if (method === "POST") {
    const reason = timedOut
      ? "Kavenegar did not respond within 15 seconds."
      : "Could not reach Kavenegar.";
    return `${reason} The message may or may not have been sent. Check the message status or the Kavenegar panel before retrying, to avoid a duplicate SMS.`;
  }
  return timedOut
    ? "Kavenegar did not respond within 15 seconds. Try again."
    : "Could not reach Kavenegar. Check your connection and try again.";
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

function asId(value: unknown): number | string | null {
  if (typeof value === "number" && Number.isFinite(value)) {
    return value;
  }
  if (typeof value === "string" && value.trim() !== "") {
    return value.trim();
  }
  return null;
}

function toIso(unixSeconds: number): string | null {
  const milliseconds = Math.abs(unixSeconds) < 10_000_000_000 ? unixSeconds * 1000 : unixSeconds;
  const date = new Date(milliseconds);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}
