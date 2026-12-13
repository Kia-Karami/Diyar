/**
 * Minimal, dependency-free client for the official Bale messenger bot API.
 *
 * API docs: https://docs.bale.ai/
 * Base URL: https://tapi.bale.ai/bot{TOKEN}/{METHOD_NAME}
 *
 * The bot token lives in the URL path, so every error produced here is run
 * through redactSecrets() before it leaves this module. The client never logs
 * requests, message text, chat ids, or tokens.
 */

const API_BASE = "https://tapi.bale.ai";
const REQUEST_TIMEOUT_MS = 15_000;
const MAX_GET_ATTEMPTS = 3;
const GET_CACHE_TTL_MS = 60_000;
const GET_CACHE_MAX_ENTRIES = 50;
const USER_AGENT = "diyar-mcp/bale (+https://github.com/Kia-Karami/Diyar)";

export const SETUP_URL = "https://docs.bale.ai/";
export const SOURCE = "bale-api";

interface CacheEntry {
  expiresAt: number;
  token: string;
  result: unknown;
  retrievedAt: string;
}

export interface ClientResult<T> {
  data: T;
  retrieved_at: string;
  cached: boolean;
}

export interface BaleBotInfo {
  id: number | string | null;
  is_bot: boolean | null;
  first_name: string | null;
  last_name: string | null;
  username: string | null;
  can_join_groups: boolean | null;
  can_read_all_group_messages: boolean | null;
  supports_inline_queries: boolean | null;
}

export interface BaleMessageSummary {
  message_id: number | string | null;
  chat_id: number | string | null;
  chat_type: string | null;
  date: number | null;
  date_iso: string | null;
}

export interface SendMessageInput {
  chat_id: string | number;
  text: string;
  parse_mode?: string;
}

export interface GetUpdatesInput {
  offset?: number;
  limit?: number;
  timeout?: number;
}

const getCache = new Map<string, CacheEntry>();

/** Test helper; the cache is otherwise managed automatically. */
export function clearCache(): void {
  getCache.clear();
}

export class BaleError extends Error {
  readonly apiStatus?: number;
  readonly retryAfterSeconds?: number;

  constructor(message: string, apiStatus?: number, retryAfterSeconds?: number) {
    super(message);
    this.name = "BaleError";
    this.apiStatus = apiStatus;
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

export function getBotToken(env: Record<string, string | undefined> = process.env): string {
  const token = env.BALE_BOT_TOKEN?.trim();
  if (!token) {
    throw new BaleError(
      `BALE_BOT_TOKEN is not set. In Bale, chat with @botfather, create a bot, and copy its token. Then set BALE_BOT_TOKEN in the MCP server environment and restart the server. Docs: ${SETUP_URL}`,
    );
  }
  return token;
}

/**
 * Remove the bot token and any /bot{token}/ path fragment from text.
 * Safe to call when no token is configured.
 */
export function redactSecrets(text: string, token?: string): string {
  const secret = token?.trim() || process.env.BALE_BOT_TOKEN?.trim();
  let redacted = text;

  if (secret !== undefined && secret.length >= 4) {
    redacted = redacted.split(secret).join("[REDACTED]");
    const encoded = encodeURIComponent(secret);
    if (encoded !== secret) {
      redacted = redacted.split(encoded).join("[REDACTED]");
    }
  }

  return redacted.replace(/\/bot[^/\s"'<>]+/g, "/bot[REDACTED]");
}

export async function sendMessage(
  input: SendMessageInput,
): Promise<ClientResult<BaleMessageSummary>> {
  const params: Record<string, string | number | undefined> = {
    chat_id: input.chat_id,
    text: input.text,
    parse_mode: input.parse_mode,
  };
  const result = await request("sendMessage", params, "POST");

  if (!isRecord(result.data)) {
    throw new BaleError(
      "Bale returned an unexpected sendMessage response. The message may or may not have been sent; check the chat before retrying.",
    );
  }

  return {
    data: summarizeMessage(result.data),
    retrieved_at: result.retrieved_at,
    cached: false,
  };
}

export async function getMe(): Promise<ClientResult<BaleBotInfo>> {
  const result = await request("getMe", {}, "GET", { cache: true });

  if (!isRecord(result.data)) {
    throw new BaleError("Bale returned an unexpected getMe response. Try again later.");
  }

  return {
    data: summarizeBot(result.data),
    retrieved_at: result.retrieved_at,
    cached: result.cached,
  };
}

export async function getUpdates(input: GetUpdatesInput = {}): Promise<ClientResult<unknown[]>> {
  const result = await request(
    "getUpdates",
    {
      offset: input.offset,
      limit: input.limit,
      timeout: input.timeout,
    },
    "GET",
    {
      // A long poll must outlive the default 15 second request timeout.
      timeoutMs: REQUEST_TIMEOUT_MS + (input.timeout ?? 0) * 1000,
    },
  );

  if (!Array.isArray(result.data)) {
    throw new BaleError("Bale returned an unexpected getUpdates response. Try again later.");
  }

  return {
    data: result.data,
    retrieved_at: result.retrieved_at,
    cached: false,
  };
}

interface RequestOptions {
  cache?: boolean;
  timeoutMs?: number;
}

interface RawResult {
  data: unknown;
  retrieved_at: string;
  cached: boolean;
}

async function request(
  methodName: string,
  params: Record<string, string | number | undefined>,
  httpMethod: "GET" | "POST",
  options: RequestOptions = {},
): Promise<RawResult> {
  const token = getBotToken();
  const fail = (message: string, apiStatus?: number, retryAfter?: number): BaleError =>
    new BaleError(redactSecrets(message, token), apiStatus, retryAfter);

  const url = new URL(`${API_BASE}/bot${token}/${methodName}`);
  const body: Record<string, string | number> = {};
  for (const [name, value] of Object.entries(params)) {
    if (value !== undefined && value !== "") {
      if (httpMethod === "GET") {
        url.searchParams.set(name, String(value));
      } else {
        body[name] = value;
      }
    }
  }

  const cacheKey = options.cache === true ? methodName : undefined;
  if (cacheKey !== undefined) {
    const cached = getCache.get(cacheKey);
    if (cached !== undefined) {
      if (cached.expiresAt > Date.now() && cached.token === token) {
        return { data: cached.result, retrieved_at: cached.retrievedAt, cached: true };
      }
      getCache.delete(cacheKey);
    }
  }

  const response = await fetchWithPolicy(
    url.toString(),
    httpMethod,
    httpMethod === "POST" ? body : undefined,
    options.timeoutMs ?? REQUEST_TIMEOUT_MS,
    fail,
  );

  const httpStatus = response.status;
  const raw = await response.text().catch(() => {
    throw fail(
      httpMethod === "POST"
        ? `Bale returned HTTP ${httpStatus} but the response could not be read. The message may or may not have been sent; check the chat before retrying.`
        : `Bale returned HTTP ${httpStatus} but the response could not be read. Try again later.`,
    );
  });

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    if (httpStatus === 401) {
      throw fail(invalidTokenError(), 401);
    }
    if (httpStatus === 403) {
      throw fail(forbiddenError(403), 403);
    }
    throw fail(nonJsonError(httpStatus, httpMethod));
  }

  if (!isRecord(parsed)) {
    if (httpStatus === 401) {
      throw fail(invalidTokenError(), 401);
    }
    if (httpStatus === 403) {
      throw fail(forbiddenError(403), 403);
    }
    throw fail(`Bale returned an unexpected response (HTTP ${httpStatus}). Try again later.`);
  }

  const ok = parsed.ok === true;
  const errorCode = asNumber(parsed.error_code) ?? httpStatus;
  const description = asString(parsed.description);
  const retryAfter = readRetryAfter(parsed.parameters);

  if (!ok || httpStatus >= 400) {
    if (httpStatus === 401 || errorCode === 401) {
      throw fail(invalidTokenError(description), 401);
    }
    if (httpStatus === 403 || errorCode === 403) {
      throw fail(forbiddenError(403, description), 403);
    }
    if (httpStatus === 429 || errorCode === 429) {
      throw fail(rateLimitError(retryAfter, description, httpMethod), 429, retryAfter);
    }
    if (errorCode >= 500 || httpStatus >= 500) {
      throw fail(serverError(httpStatus, description, httpMethod), httpStatus);
    }
    throw fail(describeApiError(errorCode, description, httpMethod), errorCode);
  }

  if (!("result" in parsed)) {
    throw fail(
      `Bale returned an unexpected response without a result (HTTP ${httpStatus}). Try again later.`,
    );
  }

  const retrievedAt = new Date().toISOString();
  if (cacheKey !== undefined) {
    getCache.set(cacheKey, {
      expiresAt: Date.now() + GET_CACHE_TTL_MS,
      token,
      result: parsed.result,
      retrievedAt,
    });
    if (getCache.size > GET_CACHE_MAX_ENTRIES) {
      const oldestKey = getCache.keys().next().value;
      if (oldestKey !== undefined) {
        getCache.delete(oldestKey);
      }
    }
  }

  return { data: parsed.result, retrieved_at: retrievedAt, cached: false };
}

async function fetchWithPolicy(
  url: string,
  httpMethod: "GET" | "POST",
  body: Record<string, string | number> | undefined,
  timeoutMs: number,
  fail: (message: string) => BaleError,
): Promise<Response> {
  const attempts = httpMethod === "GET" ? MAX_GET_ATTEMPTS : 1;

  for (let attempt = 0; attempt < attempts; attempt += 1) {
    let response: Response;
    try {
      response = await fetch(url, {
        method: httpMethod,
        headers: buildHeaders(httpMethod),
        body: body !== undefined ? JSON.stringify(body) : undefined,
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (error) {
      if (attempt < attempts - 1) {
        await sleep(backoff(attempt));
        continue;
      }
      throw fail(networkErrorMessage(httpMethod, error, timeoutMs));
    }

    const retryable = response.status === 429 || response.status >= 500;
    if (retryable && attempt < attempts - 1) {
      await response.body?.cancel().catch(() => undefined);
      await sleep(backoff(attempt));
      continue;
    }

    return response;
  }

  throw fail("Bale did not return a response. Try again later.");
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

function invalidTokenError(description?: string): string {
  return `Bale rejected the bot token (status 401): the token is invalid, revoked, or copied incorrectly. Check BALE_BOT_TOKEN; create a new token with @botfather in Bale if needed, then restart the server.${detail(description)}`;
}

function forbiddenError(status: 403, description?: string): string {
  return `Bale refused the request (status ${status}). The bot may be blocked by this user, may not be a member of this chat, or may not have permission to post there. Ask the user to start the bot or add it to the chat, then retry.${detail(description)}`;
}

function rateLimitError(
  retryAfter: number | undefined,
  description: string | undefined,
  method: "GET" | "POST",
): string {
  const wait = retryAfter !== undefined ? `${retryAfter} seconds` : "a short while";
  const sent = method === "POST" ? " The message was not sent." : "";
  return `Bale rate-limited the request (status 429).${sent} Wait ${wait}, then try again.${detail(description)}`;
}

function serverError(
  status: number,
  description: string | undefined,
  method: "GET" | "POST",
): string {
  if (method === "POST") {
    return `Bale returned HTTP ${status}. The message may or may not have been sent; check the chat before retrying to avoid sending it twice.${detail(description)}`;
  }
  return `Bale is unavailable (HTTP ${status}). Try again later.${detail(description)}`;
}

function describeApiError(
  status: number,
  description: string | undefined,
  method: "GET" | "POST",
): string {
  if (status === 400) {
    return method === "POST"
      ? `Bale rejected the message (status 400). Check chat_id, text, and parse_mode, then try again.${detail(description)}`
      : `Bale rejected the request (status 400). Check the parameters and try again.${detail(description)}`;
  }
  if (status === 404) {
    return `Bale did not recognise this method or chat (status 404).${detail(description)}`;
  }
  return `Bale request failed (status ${status}). Check the request and try again.${detail(description)}`;
}

function nonJsonError(status: number, method: "GET" | "POST"): string {
  if (method === "POST") {
    return `Bale returned a non-JSON response (HTTP ${status}). The message may or may not have been sent; check the chat before retrying.`;
  }
  return `Bale returned a non-JSON response (HTTP ${status}). The service may be unavailable; try again later.`;
}

function networkErrorMessage(method: "GET" | "POST", error: unknown, timeoutMs: number): string {
  const timedOut = error instanceof Error && error.name === "TimeoutError";
  const seconds = Math.round(timeoutMs / 1000);
  if (method === "POST") {
    const reason = timedOut
      ? `Bale did not respond within ${seconds} seconds.`
      : "Could not reach Bale.";
    return `${reason} The message may or may not have been sent. Check the chat before retrying to avoid sending it twice.`;
  }
  return timedOut
    ? `Bale did not respond within ${seconds} seconds. Try again.`
    : "Could not reach Bale. Check your connection and try again.";
}

function summarizeBot(result: Record<string, unknown>): BaleBotInfo {
  return {
    id: asId(result.id),
    is_bot: asBoolean(result.is_bot),
    first_name: asString(result.first_name) ?? null,
    last_name: asString(result.last_name) ?? null,
    username: asString(result.username) ?? null,
    can_join_groups: asBoolean(result.can_join_groups),
    can_read_all_group_messages: asBoolean(result.can_read_all_group_messages),
    supports_inline_queries: asBoolean(result.supports_inline_queries),
  };
}

function summarizeMessage(result: Record<string, unknown>): BaleMessageSummary {
  const chat = isRecord(result.chat) ? result.chat : undefined;
  const date = asNumber(result.date);

  return {
    message_id: asId(result.message_id),
    chat_id: asId(chat?.id),
    chat_type: asString(chat?.type) ?? null,
    date: date ?? null,
    date_iso: date !== undefined ? toIso(date) : null,
  };
}

function readRetryAfter(value: unknown): number | undefined {
  if (!isRecord(value)) {
    return undefined;
  }
  const seconds = asNumber(value.retry_after);
  return seconds !== undefined && seconds >= 0 ? Math.ceil(seconds) : undefined;
}

function detail(description: string | undefined): string {
  if (description === undefined) {
    return "";
  }
  const safe = stripControlCharacters(description).replace(/\s+/g, " ").trim().slice(0, 300);
  return safe.length > 0 ? ` Bale said: "${safe}".` : "";
}

function stripControlCharacters(value: string): string {
  let output = "";
  for (const character of value) {
    const code = character.codePointAt(0) ?? 0;
    output += code <= 0x1f || code === 0x7f ? " " : character;
  }
  return output;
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

function asBoolean(value: unknown): boolean | null {
  return typeof value === "boolean" ? value : null;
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
