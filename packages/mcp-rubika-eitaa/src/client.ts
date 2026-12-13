/**
 * Client for the official Rubika and Eitaa bot APIs.
 *
 * Rubika docs: https://rubika.ir/botapi/methods
 * Base URL:    https://botapi.rubika.ir/v3/{token}/{method}
 * Envelope:    { "status": "OK", "data": ... } or { "status": "INVALID_ACCESS", ... }
 *
 * Eitaa docs:  https://eitaayar.ir/api (PDF: https://eitaayar.ir/assets/download/API_eitaayar.ir.pdf)
 * Base URL:    https://eitaayar.ir/api/{token}/{method}
 * Envelope:    { "ok": true, "result": ... } or { "ok": false, "error_code": ..., "description": ... }
 *
 * Both APIs put the bot token in the URL path. Every error produced here is
 * run through redactSecrets() before it leaves this module, and the message
 * text and chat id are never included in errors or logs.
 */

const REQUEST_TIMEOUT_MS = 15_000;
const MAX_ATTEMPTS = 3;
const GET_ME_CACHE_TTL_MS = 60_000;
const USER_AGENT = "diyar-mcp/rubika-eitaa (+https://github.com/Kia-Karami/Diyar)";

export type Provider = "rubika" | "eitaa";

interface ProviderConfig {
  label: string;
  envVar: string;
  setupUrl: string;
  docsUrl: string;
  apiBase: string;
  source: string;
}

export const PROVIDERS: Record<Provider, ProviderConfig> = {
  rubika: {
    label: "Rubika",
    envVar: "RUBIKA_BOT_TOKEN",
    setupUrl: "https://rubika.ir/BotFather",
    docsUrl: "https://rubika.ir/botapi/methods",
    apiBase: "https://botapi.rubika.ir/v3",
    source: "rubika-bot-api",
  },
  eitaa: {
    label: "Eitaa",
    envVar: "EITAA_BOT_TOKEN",
    setupUrl: "https://eitaayar.ir/",
    docsUrl: "https://eitaayar.ir/api",
    apiBase: "https://eitaayar.ir/api",
    source: "eitaa-bot-api",
  },
};

export const EITAA_NO_UPDATES_MESSAGE =
  "Eitaa's official bot API documents only getMe, sendMessage, and sendDocument, and has no " +
  "getUpdates or long-polling method. messenger_get_updates is unavailable for provider eitaa; " +
  "use messenger_get_me or messenger_send_message, or use provider rubika for updates.";

export interface ClientResult<T> {
  data: T;
  retrieved_at: string;
  cached: boolean;
}

export interface SentMessage {
  message_id: string | number;
}

export interface IncomingUpdates {
  updates: unknown[];
  next_offset_id: string | number | null;
}

export class MessengerError extends Error {
  readonly provider: Provider;
  readonly httpStatus?: number;
  readonly apiStatus?: string | number;

  constructor(
    message: string,
    provider: Provider,
    options: { httpStatus?: number; apiStatus?: string | number } = {},
  ) {
    super(message);
    this.name = "MessengerError";
    this.provider = provider;
    this.httpStatus = options.httpStatus;
    this.apiStatus = options.apiStatus;
  }
}

interface MeCacheEntry {
  expiresAt: number;
  token: string;
  data: Record<string, unknown>;
  retrievedAt: string;
}

const meCache = new Map<Provider, MeCacheEntry>();

/** Test helper; the cache is otherwise managed automatically. */
export function clearCache(): void {
  meCache.clear();
}

export function getToken(
  provider: Provider,
  env: Record<string, string | undefined> = process.env,
): string {
  const config = PROVIDERS[provider];
  const token = env[config.envVar]?.trim();
  if (!token) {
    const setup =
      provider === "rubika"
        ? `Create a bot with Rubika's BotFather at ${config.setupUrl}, copy its token, and set ${config.envVar}`
        : `Create a bot in the Eitaa bot panel at ${config.setupUrl}, copy its token, and set ${config.envVar}`;
    throw new MessengerError(
      `${config.envVar} is not set. ${setup} in the MCP server environment, then restart the server.`,
      provider,
    );
  }
  return token;
}

/**
 * Remove bot tokens and /v3/{token}/ or /api/{token}/ path fragments from text.
 * Safe to call when no token is configured.
 */
export function redactSecrets(text: string, extraTokens: string[] = []): string {
  const tokens = new Set<string>();
  for (const provider of ["rubika", "eitaa"] as const) {
    const value = process.env[PROVIDERS[provider].envVar]?.trim();
    if (value !== undefined && value.length >= 4) {
      tokens.add(value);
    }
  }
  for (const token of extraTokens) {
    const value = token.trim();
    if (value.length >= 4) {
      tokens.add(value);
    }
  }

  let redacted = text;
  for (const token of tokens) {
    redacted = redacted.split(token).join("[REDACTED]");
    const encoded = encodeURIComponent(token);
    if (encoded !== token) {
      redacted = redacted.split(encoded).join("[REDACTED]");
    }
  }

  return redacted
    .replace(/\/v3\/[^/\s"'<>]+/g, "/v3/[REDACTED]")
    .replace(/\/api\/[^/\s"'<>]+/g, "/api/[REDACTED]")
    .replace(/([?&](?:token|access_token|auth)=)[^&\s]+/gi, "$1[REDACTED]");
}

export async function getMe(provider: Provider): Promise<ClientResult<Record<string, unknown>>> {
  const token = getToken(provider);
  const cached = meCache.get(provider);
  if (cached !== undefined && cached.token === token && cached.expiresAt > Date.now()) {
    return {
      data: cached.data,
      retrieved_at: cached.retrievedAt,
      cached: true,
    };
  }

  const result = await request(provider, "getMe", { readOnly: true });
  const data = provider === "rubika" ? unwrapRubikaBot(result.data) : result.data;
  meCache.set(provider, {
    expiresAt: Date.now() + GET_ME_CACHE_TTL_MS,
    token,
    data,
    retrievedAt: result.retrieved_at,
  });

  return { data, retrieved_at: result.retrieved_at, cached: false };
}

export async function sendMessage(
  provider: Provider,
  chatId: string,
  text: string,
): Promise<ClientResult<SentMessage>> {
  const result = await request(provider, "sendMessage", {
    readOnly: false,
    body: { chat_id: chatId, text },
  });

  const messageId = asId(result.data.message_id);
  if (messageId === null) {
    throw new MessengerError(
      `${PROVIDERS[provider].label} accepted the send request but returned no message_id. ` +
        "The message may have been sent; check the chat in the app before retrying, to avoid sending it twice.",
      provider,
    );
  }

  return {
    data: { message_id: messageId },
    retrieved_at: result.retrieved_at,
    cached: false,
  };
}

export async function getUpdates(
  provider: Provider,
  offsetId?: string,
  limit?: number,
): Promise<ClientResult<IncomingUpdates>> {
  if (provider === "eitaa") {
    throw new MessengerError(EITAA_NO_UPDATES_MESSAGE, "eitaa");
  }

  const body: Record<string, unknown> = { limit: limit ?? 10 };
  if (offsetId !== undefined) {
    body.offset_id = offsetId;
  }

  const result = await request(provider, "getUpdates", { readOnly: true, body });
  const updates = result.data.updates;
  if (!Array.isArray(updates)) {
    throw new MessengerError(
      "Rubika returned an unexpected getUpdates response: expected an updates array. Try again later.",
      provider,
    );
  }

  return {
    data: {
      updates,
      next_offset_id: asId(result.data.next_offset_id),
    },
    retrieved_at: result.retrieved_at,
    cached: false,
  };
}

async function request(
  provider: Provider,
  method: string,
  options: { body?: Record<string, unknown>; readOnly: boolean },
): Promise<ClientResult<Record<string, unknown>>> {
  const config = PROVIDERS[provider];
  const token = getToken(provider);
  // Rubika tokens look like "<bot_id>:<secret>". A colon is legal inside a URL
  // path segment, and the API expects it unescaped, so keep it while still
  // escaping anything that could break the path.
  const encodedToken = encodeURIComponent(token).replace(/%3A/gi, ":");
  const url = `${config.apiBase}/${encodedToken}/${method}`;
  const fail = (
    message: string,
    httpStatus?: number,
    apiStatus?: string | number,
  ): MessengerError =>
    new MessengerError(redactSecrets(message, [token]), provider, { httpStatus, apiStatus });

  const headers: Record<string, string> = {
    Accept: "application/json",
    "User-Agent": USER_AGENT,
  };
  const serialized = options.body === undefined ? undefined : JSON.stringify(options.body);
  if (serialized !== undefined) {
    headers["Content-Type"] = "application/json";
  }

  let response: Response | undefined;
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt += 1) {
    try {
      response = await fetch(url, {
        method: "POST",
        headers,
        body: serialized,
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
    } catch (error) {
      // Read-only calls are safe to retry. A send may already have reached the
      // chat, so it is never retried after a network error.
      if (options.readOnly && attempt < MAX_ATTEMPTS - 1) {
        await sleep(backoff(attempt));
        continue;
      }
      throw fail(networkErrorMessage(provider, options.readOnly, error));
    }

    // 429 means the request was rejected, so retrying a send is safe. A 5xx
    // send may have succeeded, so only read-only calls retry it.
    const retryable = response.status === 429 || (options.readOnly && response.status >= 500);
    if (retryable && attempt < MAX_ATTEMPTS - 1) {
      await sleep(backoff(attempt));
      continue;
    }

    break;
  }

  if (response === undefined) {
    throw fail(`${config.label} did not return a response. Try again later.`);
  }

  const httpStatus = response.status;
  let raw: string;
  try {
    raw = await response.text();
  } catch {
    throw fail(
      `${config.label} returned HTTP ${httpStatus} but the response could not be read. Try again later.`,
      httpStatus,
    );
  }

  if (httpStatus === 401 || httpStatus === 403) {
    throw fail(authErrorMessage(provider, httpStatus), httpStatus);
  }
  if (httpStatus === 429) {
    throw fail(rateLimitErrorMessage(provider), 429);
  }
  if (httpStatus >= 500) {
    throw fail(serverErrorMessage(provider, options.readOnly, httpStatus), httpStatus);
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw fail(
      `${config.label} returned a non-JSON response (HTTP ${httpStatus}). The service may be unavailable; try again later.`,
      httpStatus,
    );
  }

  if (!isRecord(parsed)) {
    throw fail(
      `${config.label} returned an unexpected response (HTTP ${httpStatus}). Try again later.`,
      httpStatus,
    );
  }

  const retrievedAt = new Date().toISOString();
  return provider === "rubika"
    ? parseRubikaResponse(parsed, retrievedAt, fail)
    : parseEitaaResponse(parsed, retrievedAt, fail);
}

type Fail = (message: string, httpStatus?: number, apiStatus?: string | number) => MessengerError;

function parseRubikaResponse(
  parsed: Record<string, unknown>,
  retrievedAt: string,
  fail: Fail,
): ClientResult<Record<string, unknown>> {
  const status = asString(parsed.status);
  const detail =
    asString(parsed.dev_message) ?? asString(parsed.status_det) ?? asString(parsed.message);

  if (status === "OK") {
    if (!isRecord(parsed.data)) {
      throw fail("Rubika returned status OK but no data object. Try again later.");
    }
    return { data: parsed.data, retrieved_at: retrievedAt, cached: false };
  }

  if (status === "INVALID_ACCESS" || status === "INVALID_TOKEN") {
    throw fail(authErrorMessage("rubika", undefined, detail), 401, status);
  }

  if (status !== undefined && /RATE|FLOOD|TOO_MANY/i.test(status)) {
    throw fail(rateLimitErrorMessage("rubika"), 429, status);
  }

  if (status === "INVALID_INPUT") {
    throw fail(
      "Rubika rejected the request as invalid (status INVALID_INPUT). Check that RUBIKA_BOT_TOKEN " +
        "is the complete token copied from https://rubika.ir/BotFather, and that chat_id, text, " +
        `offset_id, and limit are valid.${detailSuffix(detail)}`,
      undefined,
      status,
    );
  }

  throw fail(
    `Rubika request failed (status ${status ?? "unknown"}). Check the request and the bot, then try again.${detailSuffix(detail)}`,
    undefined,
    status,
  );
}

function parseEitaaResponse(
  parsed: Record<string, unknown>,
  retrievedAt: string,
  fail: Fail,
): ClientResult<Record<string, unknown>> {
  if (parsed.ok === true) {
    if (!isRecord(parsed.result)) {
      throw fail("Eitaa returned ok: true but no result object. Try again later.");
    }
    return { data: parsed.result, retrieved_at: retrievedAt, cached: false };
  }

  if (parsed.ok === false) {
    const code = asNumber(parsed.error_code);
    const description = asString(parsed.description);

    if (code === 401 || code === 403) {
      throw fail(authErrorMessage("eitaa", code, description), code, code);
    }
    if (code === 429) {
      throw fail(rateLimitErrorMessage("eitaa"), 429, code);
    }

    throw fail(
      `Eitaa request failed (error_code ${code ?? "unknown"}). Check the request and the bot, then try again.${detailSuffix(description)}`,
      undefined,
      code,
    );
  }

  throw fail("Eitaa returned an unexpected response (missing ok). Try again later.");
}

function unwrapRubikaBot(data: Record<string, unknown>): Record<string, unknown> {
  // Current docs describe `data: { bot: { ... } }`. Some older responses put
  // the bot fields directly in `data`, so accept both shapes.
  return isRecord(data.bot) ? data.bot : data;
}

function authErrorMessage(provider: Provider, status?: number, detail?: string): string {
  const config = PROVIDERS[provider];
  const statusText =
    status === undefined
      ? ""
      : provider === "rubika"
        ? ` (HTTP ${status})`
        : ` (error_code ${status})`;
  if (provider === "rubika") {
    return (
      `Rubika rejected the bot token${statusText}. ${config.envVar} is invalid, expired, the bot was removed, ` +
      `or the bot is not a member of the target chat. Get a token from ${config.setupUrl}, set ${config.envVar} ` +
      `in the MCP server environment, and make sure the bot can access the chat.${detailSuffix(detail)}`
    );
  }
  return (
    `Eitaa rejected the bot token${statusText}. ${config.envVar} is invalid, the bot is not active, ` +
    `or the bot is not a member of the target chat. Copy the token from the Eitaa bot panel at ${config.setupUrl}, ` +
    `set ${config.envVar} in the MCP server environment, and make sure the bot can post to the chat.${detailSuffix(detail)}`
  );
}

function rateLimitErrorMessage(provider: Provider): string {
  return `${PROVIDERS[provider].label} rate limit reached (HTTP 429). Wait a minute, then try again.`;
}

function serverErrorMessage(provider: Provider, readOnly: boolean, status: number): string {
  const label = PROVIDERS[provider].label;
  if (readOnly) {
    return `${label} returned HTTP ${status} after ${MAX_ATTEMPTS} attempts. The service may be temporarily unavailable; try again later.`;
  }
  return (
    `${label} returned HTTP ${status}. The message may or may not have been sent. ` +
    "Check the chat in the app before retrying, to avoid sending it twice."
  );
}

function networkErrorMessage(provider: Provider, readOnly: boolean, error: unknown): string {
  const label = PROVIDERS[provider].label;
  const timedOut = error instanceof Error && error.name === "TimeoutError";
  if (readOnly) {
    return timedOut
      ? `${label} did not respond within 15 seconds. Try again.`
      : `Could not reach ${label}. Check your connection and try again.`;
  }
  const reason = timedOut
    ? `${label} did not respond within 15 seconds.`
    : `Could not reach ${label}.`;
  return (
    `${reason} The message may or may not have been sent. ` +
    "Check the chat in the app before retrying, to avoid sending it twice."
  );
}

function detailSuffix(detail?: string): string {
  if (detail === undefined) {
    return "";
  }
  const safe = stripControlCharacters(detail).replace(/\s+/g, " ").trim().slice(0, 300);
  return safe.length > 0 ? ` The API said: "${safe}".` : "";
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

function asId(value: unknown): string | number | null {
  if (typeof value === "number" && Number.isFinite(value)) {
    return value;
  }
  if (typeof value === "string" && value.trim() !== "") {
    return value.trim();
  }
  return null;
}
