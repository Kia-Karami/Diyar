/**
 * Minimal, dependency-free client for the official Telegram Bot API.
 *
 * API docs: https://core.telegram.org/bots/api
 * Base URL: https://api.telegram.org/bot<token>/<method>
 *
 * The bot token lives in the URL path, so every error produced here is passed
 * through redactSecrets() before it leaves this module.
 */

const API_BASE = "https://api.telegram.org";
const REQUEST_TIMEOUT_MS = 15_000;
const MAX_ATTEMPTS = 3;
/** Do not sit on a long rate-limit delay inside one tool call; report it instead. */
const MAX_RETRY_WAIT_MS = 2_000;
const GET_ME_CACHE_TTL_MS = 60_000;
const GET_CHAT_CACHE_TTL_MS = 30_000;
const CACHE_MAX_ENTRIES = 50;
const USER_AGENT = "diyar-mcp/telegram (+https://github.com/Kia-Karami/Diyar)";

export const SETUP_URL = "https://t.me/BotFather";
export const SOURCE = "telegram-bot-api";
export const MAX_MESSAGE_LENGTH = 4096;

export interface TelegramUser {
  id: number;
  is_bot: boolean;
  first_name: string;
  last_name: string | null;
  username: string | null;
  language_code: string | null;
  is_premium: boolean | null;
}

export interface TelegramChat {
  id: number;
  type: string;
  title: string | null;
  username: string | null;
  first_name: string | null;
  last_name: string | null;
  description: string | null;
  member_count: number | null;
  is_forum: boolean | null;
}

export interface TelegramSentMessage {
  message_id: number;
  /** Telegram's Unix timestamp (seconds) for the message. */
  date: number;
  date_iso: string | null;
  chat: TelegramChat;
}

export interface TelegramUpdate {
  update_id: number;
  [key: string]: unknown;
}

export interface ClientResult<T> {
  data: T;
  retrieved_at: string;
  cached: boolean;
}

export interface SendMessageInput {
  chatId: number | string;
  text: string;
  parseMode?: string;
  disablePreview?: boolean;
}

export interface GetUpdatesInput {
  offset?: number;
  limit?: number;
  timeout?: number;
}

interface CacheEntry {
  expiresAt: number;
  token: string;
  result: unknown;
  retrievedAt: string;
}

interface RequestOptions {
  httpMethod: "GET" | "POST";
  query?: Record<string, string | number | undefined>;
  body?: Record<string, unknown>;
  cacheTtlMs?: number;
  /** A send is never retried after a network error or a 5xx. */
  isAction?: boolean;
}

interface ApiResult {
  result: unknown;
  retrieved_at: string;
  cached: boolean;
}

const getCache = new Map<string, CacheEntry>();

/** Test helper; the cache is otherwise managed automatically. */
export function clearCache(): void {
  getCache.clear();
}

export class TelegramError extends Error {
  readonly httpStatus?: number;
  readonly errorCode?: number;
  readonly retryAfter?: number;

  constructor(
    message: string,
    options: { httpStatus?: number; errorCode?: number; retryAfter?: number } = {},
  ) {
    super(message);
    this.name = "TelegramError";
    this.httpStatus = options.httpStatus;
    this.errorCode = options.errorCode;
    this.retryAfter = options.retryAfter;
  }
}

export function getBotToken(env: Record<string, string | undefined> = process.env): string {
  const token = env.TELEGRAM_BOT_TOKEN?.trim();
  if (!token) {
    throw new TelegramError(
      `TELEGRAM_BOT_TOKEN is not set. Create a bot with @BotFather at ${SETUP_URL}, copy its token, and set TELEGRAM_BOT_TOKEN in the MCP server environment, then restart the server.`,
    );
  }
  if (/[\s/?#]/.test(token)) {
    throw new TelegramError(
      `TELEGRAM_BOT_TOKEN contains characters that cannot appear in a Bot API URL. Copy the token exactly from @BotFather at ${SETUP_URL}, update TELEGRAM_BOT_TOKEN, and restart the server.`,
    );
  }
  return token;
}

/**
 * Remove the bot token and any /bot<token>/ path fragment from text.
 * Safe to call when no token is configured.
 */
export function redactSecrets(text: string, token?: string): string {
  const botToken = token?.trim() || process.env.TELEGRAM_BOT_TOKEN?.trim();
  let redacted = text;

  if (botToken !== undefined && botToken.length >= 4) {
    redacted = redacted.split(botToken).join("[REDACTED]");
    const encoded = encodeURIComponent(botToken);
    if (encoded !== botToken) {
      redacted = redacted.split(encoded).join("[REDACTED]");
    }
  }

  return redacted.replace(/\/bot[^/\s"'<>]+/g, "/bot[REDACTED]");
}

export async function sendMessage(
  input: SendMessageInput,
): Promise<ClientResult<TelegramSentMessage>> {
  const body: Record<string, unknown> = {
    chat_id: input.chatId,
    text: input.text,
  };
  if (input.parseMode !== undefined) {
    body.parse_mode = input.parseMode;
  }
  if (input.disablePreview === true) {
    body.link_preview_options = { is_disabled: true };
  }

  const result = await request("sendMessage", {
    httpMethod: "POST",
    body,
    isAction: true,
  });

  return {
    data: normalizeSentMessage(result.result),
    retrieved_at: result.retrieved_at,
    cached: result.cached,
  };
}

export async function getMe(): Promise<ClientResult<TelegramUser>> {
  const result = await request("getMe", {
    httpMethod: "GET",
    cacheTtlMs: GET_ME_CACHE_TTL_MS,
  });

  return {
    data: normalizeUser(result.result),
    retrieved_at: result.retrieved_at,
    cached: result.cached,
  };
}

export async function getUpdates(
  input: GetUpdatesInput = {},
): Promise<ClientResult<TelegramUpdate[]>> {
  const result = await request("getUpdates", {
    httpMethod: "GET",
    query: {
      offset: input.offset,
      limit: input.limit,
      timeout: input.timeout,
    },
  });

  return {
    data: normalizeUpdates(result.result),
    retrieved_at: result.retrieved_at,
    cached: result.cached,
  };
}

export async function getChat(chatId: number | string): Promise<ClientResult<TelegramChat>> {
  const result = await request("getChat", {
    httpMethod: "GET",
    query: { chat_id: String(chatId) },
    cacheTtlMs: GET_CHAT_CACHE_TTL_MS,
  });

  return {
    data: normalizeChat(result.result),
    retrieved_at: result.retrieved_at,
    cached: result.cached,
  };
}

async function request(path: string, options: RequestOptions): Promise<ApiResult> {
  const token = getBotToken();
  const fail = (
    message: string,
    details: { httpStatus?: number; errorCode?: number; retryAfter?: number } = {},
  ): TelegramError => new TelegramError(redactSecrets(message, token), details);

  const url = new URL(`${API_BASE}/bot${token}/${path}`);
  for (const [name, value] of Object.entries(options.query ?? {})) {
    if (value !== undefined) {
      url.searchParams.set(name, String(value));
    }
  }

  const cacheKey =
    options.cacheTtlMs !== undefined ? `${path}?${url.searchParams.toString()}` : undefined;
  if (cacheKey !== undefined) {
    const cached = getCache.get(cacheKey);
    if (cached !== undefined) {
      if (cached.expiresAt > Date.now() && cached.token === token) {
        return {
          result: cached.result,
          retrieved_at: cached.retrievedAt,
          cached: true,
        };
      }
      getCache.delete(cacheKey);
    }
  }

  const init: RequestInit = {
    method: options.httpMethod,
    headers: buildHeaders(options.httpMethod),
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  };
  const requestUrl = url.toString();

  let response: Response | undefined;
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt += 1) {
    try {
      response = await fetch(requestUrl, init);
    } catch (error) {
      // A send may already have reached Telegram. Retrying could post twice.
      if (options.isAction === true) {
        throw fail(networkErrorMessage(true, error));
      }
      if (attempt < MAX_ATTEMPTS - 1) {
        await sleep(backoff(attempt));
        continue;
      }
      throw fail(networkErrorMessage(false, error));
    }

    const status = response.status;
    const retryable = status === 429 || (options.isAction !== true && status >= 500);
    if (!retryable || attempt >= MAX_ATTEMPTS - 1) {
      break;
    }

    const retryAfter = status === 429 ? await readRetryAfter(response) : undefined;
    if (retryAfter !== undefined && retryAfter * 1000 > MAX_RETRY_WAIT_MS) {
      throw fail(rateLimitMessage(retryAfter), {
        httpStatus: status,
        errorCode: 429,
        retryAfter,
      });
    }

    // A 429 means Telegram rejected the request, so an action is safe to retry.
    await sleep(retryAfter !== undefined ? retryAfter * 1000 : backoff(attempt));
  }

  if (response === undefined) {
    throw fail("Telegram did not return a response. Try again later.");
  }

  const httpStatus = response.status;
  let raw: string;
  try {
    raw = await response.text();
  } catch {
    throw fail(
      `Telegram returned HTTP ${httpStatus} but the response could not be read. Try again later.${actionUncertainty(options.isAction === true)}`,
    );
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    if (httpStatus === 401 || httpStatus === 403 || httpStatus === 404) {
      throw fail(
        describeTelegramError(
          httpStatus,
          httpStatus,
          undefined,
          undefined,
          options.isAction === true,
        ),
        {
          httpStatus,
          errorCode: httpStatus,
        },
      );
    }
    throw fail(
      `Telegram returned a non-JSON response (HTTP ${httpStatus}). The service may be unavailable; try again later.${actionUncertainty(options.isAction === true)}`,
      { httpStatus },
    );
  }

  if (!isRecord(parsed)) {
    if (httpStatus === 401 || httpStatus === 403 || httpStatus === 404) {
      throw fail(
        describeTelegramError(
          httpStatus,
          httpStatus,
          undefined,
          undefined,
          options.isAction === true,
        ),
        {
          httpStatus,
          errorCode: httpStatus,
        },
      );
    }
    throw fail(
      `Telegram returned an unexpected response (HTTP ${httpStatus}). Try again later.${actionUncertainty(options.isAction === true)}`,
      { httpStatus },
    );
  }

  const ok = parsed.ok;
  if (ok === true && httpStatus < 400) {
    const retrievedAt = new Date().toISOString();
    if (cacheKey !== undefined && options.cacheTtlMs !== undefined) {
      getCache.set(cacheKey, {
        expiresAt: Date.now() + options.cacheTtlMs,
        token,
        result: parsed.result,
        retrievedAt,
      });
      if (getCache.size > CACHE_MAX_ENTRIES) {
        const oldestKey = getCache.keys().next().value;
        if (oldestKey !== undefined) {
          getCache.delete(oldestKey);
        }
      }
    }
    return { result: parsed.result, retrieved_at: retrievedAt, cached: false };
  }

  const description = asString(parsed.description);
  const errorCode = asNumber(parsed.error_code) ?? httpStatus;
  const parameters = isRecord(parsed.parameters) ? parsed.parameters : undefined;
  const retryAfter = asNumber(parameters?.retry_after);

  if (
    ok !== true &&
    ok !== false &&
    (httpStatus === 401 || httpStatus === 403 || httpStatus === 404)
  ) {
    throw fail(
      describeTelegramError(
        httpStatus,
        httpStatus,
        description,
        retryAfter,
        options.isAction === true,
      ),
      {
        httpStatus,
        errorCode,
        retryAfter,
      },
    );
  }

  if (ok !== true && ok !== false) {
    throw fail(
      `Telegram returned an unexpected response (HTTP ${httpStatus}). Try again later.${actionUncertainty(options.isAction === true)}`,
      { httpStatus, errorCode },
    );
  }

  throw fail(
    describeTelegramError(
      httpStatus,
      errorCode,
      description,
      retryAfter,
      options.isAction === true,
    ),
    { httpStatus, errorCode, retryAfter },
  );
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

async function readRetryAfter(response: Response): Promise<number | undefined> {
  try {
    const body: unknown = await response.clone().json();
    if (!isRecord(body) || !isRecord(body.parameters)) {
      return undefined;
    }
    return asNumber(body.parameters.retry_after);
  } catch {
    return undefined;
  }
}

function describeTelegramError(
  httpStatus: number,
  errorCode: number,
  description: string | undefined,
  retryAfter: number | undefined,
  isAction: boolean,
): string {
  const detail = descriptionDetail(description);
  const uncertainty = actionUncertainty(isAction);
  const code = errorCode;

  if (code === 401) {
    return `Telegram rejected the bot token (HTTP 401). TELEGRAM_BOT_TOKEN is invalid or was revoked. Get a valid token from @BotFather at ${SETUP_URL}, update the MCP server environment, and restart the server.${detail}`;
  }

  if (code === 403) {
    return `Telegram refused the request (HTTP 403). The bot may be blocked by the user, removed from the chat, or missing the permission this chat needs. Check the chat and the bot's admin rights.${detail}${uncertainty}`;
  }

  if (code === 404) {
    return `Telegram returned 404 Not Found. For a Bot API method this usually means TELEGRAM_BOT_TOKEN is invalid or incomplete. Copy the token from @BotFather at ${SETUP_URL} again.${detail}`;
  }

  if (code === 409) {
    return `Telegram returned 409 Conflict. A webhook may be active for this bot, which stops getUpdates from working; remove the webhook or use webhook delivery instead.${detail}`;
  }

  if (code === 400) {
    return `Telegram rejected the request (HTTP 400). Check chat_id, the text and its length, and parse_mode, and make sure the bot can access the chat.${detail}${uncertainty}`;
  }

  if (code === 429) {
    const wait =
      retryAfter !== undefined
        ? ` Wait ${retryAfter} seconds and try again.`
        : " Wait a short while and try again.";
    return `Telegram rate-limited the request (HTTP 429).${wait}${detail}`;
  }

  if (httpStatus >= 500 || code >= 500) {
    return `Telegram is unavailable (HTTP ${code}). Try again later.${detail}${uncertainty}`;
  }

  return `Telegram request failed (HTTP ${httpStatus}, error ${code}). Check the request and try again.${detail}${uncertainty}`;
}

function rateLimitMessage(retryAfter: number): string {
  return `Telegram rate-limited the request (HTTP 429). Wait ${retryAfter} seconds and try again. No retry was attempted because the requested wait is longer than this server allows inside one call.`;
}

function actionUncertainty(isAction: boolean): string {
  return isAction
    ? " The message may or may not have been sent. Check the chat before retrying, to avoid sending it twice."
    : "";
}

function descriptionDetail(description: string | undefined): string {
  if (description === undefined) {
    return "";
  }
  const safe = stripControlCharacters(description).replace(/\s+/g, " ").trim().slice(0, 300);
  return safe.length > 0 ? ` Telegram said: "${safe}".` : "";
}

function networkErrorMessage(isAction: boolean, error: unknown): string {
  const timedOut = error instanceof Error && error.name === "TimeoutError";
  if (isAction) {
    const reason = timedOut
      ? "Telegram did not respond within 15 seconds."
      : "Could not reach Telegram.";
    return `${reason} The message may or may not have been sent. Check the chat before retrying, to avoid sending it twice.`;
  }
  return timedOut
    ? "Telegram did not respond within 15 seconds. Try again."
    : "Could not reach Telegram. Check your connection and try again.";
}

function normalizeUser(value: unknown): TelegramUser {
  if (!isRecord(value)) {
    throw new TelegramError("Telegram returned an unexpected user object. Try again later.");
  }
  const id = asNumber(value.id);
  if (id === undefined || typeof value.is_bot !== "boolean") {
    throw new TelegramError(
      "Telegram returned a user object without an id or is_bot flag. Try again later.",
    );
  }

  return {
    id,
    is_bot: value.is_bot,
    first_name: asString(value.first_name) ?? "",
    last_name: asString(value.last_name) ?? null,
    username: asString(value.username) ?? null,
    language_code: asString(value.language_code) ?? null,
    is_premium: typeof value.is_premium === "boolean" ? value.is_premium : null,
  };
}

function normalizeChat(value: unknown): TelegramChat {
  if (!isRecord(value)) {
    throw new TelegramError("Telegram returned an unexpected chat object. Try again later.");
  }
  const id = asNumber(value.id);
  const type = asString(value.type);
  if (id === undefined || type === undefined) {
    throw new TelegramError(
      "Telegram returned a chat object without an id or type. Try again later.",
    );
  }

  return {
    id,
    type,
    title: asString(value.title) ?? null,
    username: asString(value.username) ?? null,
    first_name: asString(value.first_name) ?? null,
    last_name: asString(value.last_name) ?? null,
    description: asString(value.description) ?? null,
    member_count: asNumber(value.member_count) ?? null,
    is_forum: typeof value.is_forum === "boolean" ? value.is_forum : null,
  };
}

function normalizeSentMessage(value: unknown): TelegramSentMessage {
  if (!isRecord(value)) {
    throw new TelegramError(
      "Telegram accepted the request but returned an unexpected message object. Check the chat before retrying, to avoid sending the message twice.",
    );
  }
  const messageId = asNumber(value.message_id);
  const date = asNumber(value.date);
  if (messageId === undefined || date === undefined) {
    throw new TelegramError(
      "Telegram accepted the request but the message object had no message_id or date. Check the chat before retrying, to avoid sending the message twice.",
    );
  }

  return {
    message_id: messageId,
    date,
    date_iso: toIso(date),
    chat: normalizeChat(value.chat),
  };
}

function normalizeUpdates(value: unknown): TelegramUpdate[] {
  if (!Array.isArray(value)) {
    throw new TelegramError(
      "Telegram returned an unexpected updates response: expected a list. Try again later.",
    );
  }

  return value.map((entry) => {
    if (!isRecord(entry)) {
      throw new TelegramError(
        "Telegram returned an update that is not an object. Try again later.",
      );
    }
    const updateId = asNumber(entry.update_id);
    if (updateId === undefined) {
      throw new TelegramError("Telegram returned an update without update_id. Try again later.");
    }
    return { ...entry, update_id: updateId };
  });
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

function toIso(unixSeconds: number): string | null {
  const milliseconds = Math.abs(unixSeconds) < 10_000_000_000 ? unixSeconds * 1000 : unixSeconds;
  const date = new Date(milliseconds);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}
