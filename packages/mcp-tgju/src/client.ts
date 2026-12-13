import {
  COIN_ITEMS,
  CRYPTO_ITEMS,
  CURRENCY_ITEMS,
  DEFAULT_COIN_ITEMS,
  DEFAULT_CRYPTO_SYMBOLS,
  DEFAULT_CURRENCIES,
  DEFAULT_GOLD_ITEMS,
  GOLD_ITEMS,
  type CatalogItem,
} from "./catalog.js";

/**
 * TGJU's own web client reads this public JSON feed. It is not an official,
 * documented API: the URL, shape, and availability can change without notice.
 */
export const FEED_URL = "https://call1.tgju.org/ajax.json";

const USER_AGENT = "diyar-mcp/tgju (+https://github.com/Kia-Karami/Diyar)";
const REQUEST_TIMEOUT_MS = 15_000;
const MAX_RETRIES = 2;
const RETRY_BASE_DELAY_MS = 400;
const MAX_RETRY_DELAY_MS = 5_000;
const TEHRAN_OFFSET = "+03:30";

export const CACHE_TTL_MS = 45_000;

export type Unit = "toman" | "rial";
export type UnitLabel = "Toman" | "Rial";
export type Direction = "up" | "down" | "unchanged";
export type QuoteKind = "currency" | "gold" | "coin" | "crypto";

export type TgjuErrorCode =
  | "invalid_input"
  | "not_found"
  | "rate_limited"
  | "forbidden"
  | "server_error"
  | "http_error"
  | "invalid_response"
  | "network_error";

export class TgjuError extends Error {
  readonly code: TgjuErrorCode;
  readonly status: number | undefined;

  constructor(code: TgjuErrorCode, message: string, status?: number) {
    super(message);
    this.name = "TgjuError";
    this.code = code;
    this.status = status;
  }
}

export interface Quote {
  /** Stable short key, e.g. "USD", "gram18", "emami", "BTC". */
  key: string;
  /** TGJU feed slug, e.g. "price_dollar_rl". */
  slug: string;
  name: string;
  name_fa: string;
  /** Price in `unit`. */
  price: number;
  unit: UnitLabel;
  /** Signed change in `unit`; negative means the price fell. */
  change: number;
  /** Signed percentage change. */
  change_percent: number;
  direction: Direction;
  high: number | null;
  low: number | null;
  /** Quote time from TGJU, in Tehran time (UTC+03:30), or null if absent. */
  as_of: string | null;
  profile_url: string;
  /** True when the price was derived rather than read directly from TGJU. */
  derived?: boolean;
  derivation?: string;
  /** Original quote when `derived` is true (the gold ounce is quoted in USD). */
  quoted?: {
    price: number;
    unit: "USD";
    change: number;
    change_percent: number;
    as_of: string | null;
    rate_slug: string;
    rate_as_of: string | null;
  };
}

export interface QuotesResult {
  kind: QuoteKind;
  unit: UnitLabel;
  items: Quote[];
  /** Requested keys that TGJU's feed did not contain. */
  missing: string[];
  source: string;
  retrieved_at: string;
}

interface FeedData {
  current: Record<string, Record<string, unknown>>;
  retrievedAt: string;
}

interface CachedFeed extends FeedData {
  expiresAt: number;
}

const cache = new Map<string, CachedFeed>();

export function clearCache(): void {
  cache.clear();
}

function record(value: unknown): Record<string, unknown> | null {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

const PERSIAN_DIGITS = "۰۱۲۳۴۵۶۷۸۹";
const ARABIC_DIGITS = "٠١٢٣٤٥٦٧٨٩";

function parseNumber(value: unknown): number | null {
  if (typeof value === "number") {
    return Number.isFinite(value) ? value : null;
  }
  if (typeof value !== "string") return null;

  const normalized = value
    .trim()
    .replace(/[۰-۹]/g, (digit) => String(PERSIAN_DIGITS.indexOf(digit)))
    .replace(/[٠-٩]/g, (digit) => String(ARABIC_DIGITS.indexOf(digit)))
    .replace(/[,\s]/g, "")
    .replace(/[^0-9.+-]/g, "");

  if (!/^[+-]?(?:\d+\.?\d*|\.\d+)$/.test(normalized)) return null;

  const number = Number(normalized);
  return Number.isFinite(number) ? number : null;
}

function round(value: number): number {
  return Math.round(value * 100) / 100;
}

function convert(value: number, unit: Unit): number;
function convert(value: number | null, unit: Unit): number | null;
function convert(value: number | null, unit: Unit): number | null {
  if (value === null) return null;
  return round(unit === "toman" ? value / 10 : value);
}

function unitLabel(unit: Unit): UnitLabel {
  return unit === "toman" ? "Toman" : "Rial";
}

function directionOf(raw: unknown, change: number | null): Direction {
  if (change === null || change === 0) return "unchanged";
  const value = typeof raw === "string" ? raw.trim().toLowerCase() : "";
  if (value === "low" || value === "down" || value === "decrease") return "down";
  if (value === "high" || value === "up" || value === "increase") return "up";
  return change < 0 ? "down" : "up";
}

function parseTimestamp(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const text = value.trim();
  if (text === "") return null;

  const withTime = text.match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2}):(\d{2})$/);
  if (withTime !== null) {
    const [, year, month, day, hour, minute, second] = withTime;
    if (!year || !month || !day || !hour || !minute || !second) return null;
    return `${year}-${month}-${day}T${hour}:${minute}:${second}${TEHRAN_OFFSET}`;
  }

  const dateOnly = text.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (dateOnly !== null) {
    const [, year, month, day] = dateOnly;
    if (!year || !month || !day) return null;
    return `${year}-${month}-${day}T00:00:00${TEHRAN_OFFSET}`;
  }

  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(text)) {
    return text;
  }

  return null;
}

function profileUrl(slug: string): string {
  return `https://www.tgju.org/profile/${encodeURIComponent(slug)}`;
}

function stripInvisible(value: string): string {
  let result = "";
  for (const char of value) {
    const code = char.codePointAt(0) ?? 0;
    if ((code >= 0x200b && code <= 0x200f) || code === 0x2060 || code === 0xfeff) continue;
    result += char;
  }
  return result;
}

function normalizeKey(value: string): string {
  return stripInvisible(value.trim().toLowerCase())
    .replace(/[يى]/g, "ی")
    .replace(/ك/g, "ک")
    .replace(/[\s_-]+/g, "")
    .replace(/[.()/]+/g, "");
}

function resolveItems(
  catalog: CatalogItem[],
  requested: string[] | undefined,
  defaults: string[],
  label: string,
): CatalogItem[] {
  const inputs = requested ?? defaults;
  if (inputs.length === 0) {
    throw new TgjuError(
      "invalid_input",
      `Pass at least one ${label}. Valid values: ${catalog.map((item) => item.key).join(", ")}.`,
    );
  }

  const resolved: CatalogItem[] = [];
  const unknown: string[] = [];

  for (const input of inputs) {
    if (typeof input !== "string" || input.trim() === "") {
      unknown.push(String(input));
      continue;
    }

    const wanted = normalizeKey(input);
    const found = catalog.find(
      (item) =>
        normalizeKey(item.key) === wanted ||
        normalizeKey(item.slug) === wanted ||
        item.aliases.some((alias) => normalizeKey(alias) === wanted),
    );

    if (found === undefined) {
      unknown.push(input);
    } else if (!resolved.some((item) => item.key === found.key)) {
      resolved.push(found);
    }
  }

  if (unknown.length > 0) {
    throw new TgjuError(
      "invalid_input",
      `Unknown ${label}: ${unknown.map((value) => `"${value}"`).join(", ")}. Valid values: ${catalog
        .map((item) => item.key)
        .join(", ")}.`,
    );
  }

  return resolved;
}

function normalizeUnit(value: string | undefined): Unit {
  if (value === undefined) return "toman";
  if (value === "toman" || value === "rial") return value;
  throw new TgjuError("invalid_input", 'Unit must be "toman" or "rial".');
}

function statusError(status: number): TgjuError {
  if (status === 429) {
    return new TgjuError(
      "rate_limited",
      "TGJU is rate-limiting this client (HTTP 429) after retries. Wait about a minute, then try again.",
      429,
    );
  }
  if (status === 403) {
    return new TgjuError(
      "forbidden",
      "TGJU blocked this request (HTTP 403). Its public feed may be blocking automated traffic. Wait a moment and retry from a normal network; do not attempt to bypass the protection.",
      403,
    );
  }
  if (status === 404) {
    return new TgjuError(
      "http_error",
      "TGJU's public feed returned HTTP 404. The feed URL may have changed; check https://www.tgju.org/ and try again later.",
      404,
    );
  }
  if (status >= 500) {
    return new TgjuError(
      "server_error",
      `TGJU's feed returned a server error (HTTP ${status}) after retries. Try again in a minute.`,
      status,
    );
  }
  return new TgjuError(
    "http_error",
    `TGJU returned HTTP ${status}. Try again; if it persists, the public feed may have changed.`,
    status,
  );
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function retryAfterMs(value: string | null): number | null {
  if (value === null) return null;

  const seconds = Number(value);
  if (Number.isFinite(seconds) && seconds >= 0) {
    return Math.min(seconds * 1000, MAX_RETRY_DELAY_MS);
  }

  const date = Date.parse(value);
  if (Number.isFinite(date)) {
    return Math.min(Math.max(date - Date.now(), 0), MAX_RETRY_DELAY_MS);
  }

  return null;
}

async function fetchWithRetry(url: string): Promise<Response> {
  const headers: Record<string, string> = {
    Accept: "application/json, text/plain, */*",
    "Accept-Language": "fa-IR,fa;q=0.9,en;q=0.8",
    "User-Agent": USER_AGENT,
  };

  for (let attempt = 0; attempt <= MAX_RETRIES; attempt += 1) {
    let response: Response;
    try {
      response = await fetch(url, {
        method: "GET",
        headers,
        redirect: "follow",
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
    } catch {
      throw new TgjuError(
        "network_error",
        "Could not reach TGJU. Check the network connection, then try again.",
      );
    }

    const retryable = response.status === 429 || response.status >= 500;
    if (!retryable) return response;

    if (attempt === MAX_RETRIES) throw statusError(response.status);

    const wait =
      retryAfterMs(response.headers.get("retry-after")) ??
      Math.min(RETRY_BASE_DELAY_MS * 2 ** attempt, MAX_RETRY_DELAY_MS);
    await sleep(wait);
  }

  throw new TgjuError(
    "server_error",
    "TGJU did not return a usable response after retries. Try again in a minute.",
  );
}

function parseCurrent(body: unknown): Record<string, Record<string, unknown>> {
  const root = record(body);
  const current = record(root?.current);
  if (root === null || current === null) {
    throw new TgjuError(
      "invalid_response",
      "TGJU's feed returned an unexpected shape (the current object is missing). The public feed may have changed; try again later.",
    );
  }

  const result: Record<string, Record<string, unknown>> = {};
  for (const [key, value] of Object.entries(current)) {
    const entry = record(value);
    if (entry !== null) result[key] = entry;
  }
  return result;
}

async function requestFeed(): Promise<FeedData> {
  const cached = cache.get(FEED_URL);
  if (cached !== undefined && cached.expiresAt > Date.now()) {
    return { current: cached.current, retrievedAt: cached.retrievedAt };
  }

  const response = await fetchWithRetry(FEED_URL);
  if (!response.ok) throw statusError(response.status);

  const raw = await response.text();
  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    throw new TgjuError(
      "invalid_response",
      `TGJU returned a non-JSON response (HTTP ${response.status}). Its public feed may have changed or be blocked; try again later, or open https://www.tgju.org/ in a browser to confirm the data is reachable.`,
      response.status,
    );
  }

  const current = parseCurrent(body);
  const retrievedAt = new Date().toISOString();
  if (cache.size >= 10) {
    const oldest = cache.keys().next().value;
    if (typeof oldest === "string") cache.delete(oldest);
  }
  cache.set(FEED_URL, { current, retrievedAt, expiresAt: Date.now() + CACHE_TTL_MS });
  return { current, retrievedAt };
}

function buildQuote(
  item: CatalogItem,
  current: Record<string, Record<string, unknown>>,
  unit: Unit,
): Quote | null {
  const raw = record(current[item.slug]);
  if (raw === null) return null;

  const price = parseNumber(raw.p);
  if (price === null || price < 0) return null;

  const high = parseNumber(raw.h);
  const low = parseNumber(raw.l);
  const rawChange = parseNumber(raw.d);
  const rawPercent = parseNumber(raw.dp);
  const direction = directionOf(raw.dt, rawChange);
  const sign = direction === "down" ? -1 : 1;
  const changeMagnitude = rawChange === null ? 0 : Math.abs(rawChange);
  const percentMagnitude = rawPercent === null ? 0 : Math.abs(rawPercent);

  return {
    key: item.key,
    slug: item.slug,
    name: item.name,
    name_fa: item.name_fa,
    price: convert(price, unit),
    unit: unitLabel(unit),
    change: convert(sign * changeMagnitude, unit),
    change_percent: round(sign * percentMagnitude),
    direction,
    high: convert(high, unit),
    low: convert(low, unit),
    as_of: parseTimestamp(raw.ts),
    profile_url: profileUrl(item.slug),
  };
}

function buildOunceQuote(
  item: CatalogItem,
  current: Record<string, Record<string, unknown>>,
  unit: Unit,
): Quote | null {
  const ons = record(current["ons"]);
  const usd = record(current["price_dollar_rl"]);
  if (ons === null || usd === null) return null;

  const onsPrice = parseNumber(ons.p);
  const rate = parseNumber(usd.p);
  if (onsPrice === null || rate === null || onsPrice <= 0 || rate <= 0) return null;

  const onsHigh = parseNumber(ons.h) ?? onsPrice;
  const onsLow = parseNumber(ons.l) ?? onsPrice;
  const rawChange = parseNumber(ons.d) ?? 0;
  const rawPercent = parseNumber(ons.dp) ?? 0;
  const direction = directionOf(ons.dt, rawChange);
  const sign = direction === "down" ? -1 : 1;
  const changeMagnitude = Math.abs(rawChange);
  const percentMagnitude = Math.abs(rawPercent);
  const asOf = parseTimestamp(ons.ts);
  const rateAsOf = parseTimestamp(usd.ts);

  return {
    key: item.key,
    slug: item.slug,
    name: item.name,
    name_fa: item.name_fa,
    price: convert(onsPrice * rate, unit),
    unit: unitLabel(unit),
    change: convert(sign * changeMagnitude * rate, unit),
    change_percent: round(sign * percentMagnitude),
    direction,
    high: convert(onsHigh * rate, unit),
    low: convert(onsLow * rate, unit),
    as_of: asOf,
    profile_url: profileUrl(item.slug),
    derived: true,
    derivation: "ons (USD per ounce) multiplied by price_dollar_rl (Rial per USD)",
    quoted: {
      price: onsPrice,
      unit: "USD",
      change: sign * changeMagnitude,
      change_percent: round(sign * percentMagnitude),
      as_of: asOf,
      rate_slug: "price_dollar_rl",
      rate_as_of: rateAsOf,
    },
  };
}

async function query(
  kind: QuoteKind,
  catalog: CatalogItem[],
  defaults: string[],
  requested: string[] | undefined,
  unitInput: string | undefined,
  label: string,
): Promise<QuotesResult> {
  const selected = resolveItems(catalog, requested, defaults, label);
  const unit = normalizeUnit(unitInput);
  const { current, retrievedAt } = await requestFeed();

  const items: Quote[] = [];
  const missing: string[] = [];

  for (const item of selected) {
    const quote = item.derived_from_usd
      ? buildOunceQuote(item, current, unit)
      : buildQuote(item, current, unit);

    if (quote === null) missing.push(item.key);
    else items.push(quote);
  }

  if (items.length === 0) {
    throw new TgjuError(
      "not_found",
      `TGJU's live feed did not include ${missing.join(", ")}. The feed may be temporarily incomplete; try again or request another item. Valid values: ${catalog
        .map((item) => item.key)
        .join(", ")}.`,
    );
  }

  return {
    kind,
    unit: unitLabel(unit),
    items,
    missing,
    source: FEED_URL,
    retrieved_at: retrievedAt,
  };
}

export async function getCurrency(options: {
  currencies?: string[] | undefined;
  unit?: string | undefined;
}): Promise<QuotesResult> {
  return query(
    "currency",
    CURRENCY_ITEMS,
    DEFAULT_CURRENCIES,
    options.currencies,
    options.unit,
    "currency code",
  );
}

export async function getGold(options: {
  items?: string[] | undefined;
  unit?: string | undefined;
}): Promise<QuotesResult> {
  return query("gold", GOLD_ITEMS, DEFAULT_GOLD_ITEMS, options.items, options.unit, "gold item");
}

export async function getCoins(options: {
  items?: string[] | undefined;
  unit?: string | undefined;
}): Promise<QuotesResult> {
  return query("coin", COIN_ITEMS, DEFAULT_COIN_ITEMS, options.items, options.unit, "coin item");
}

export async function getCrypto(options: {
  symbols?: string[] | undefined;
  unit?: string | undefined;
}): Promise<QuotesResult> {
  return query(
    "crypto",
    CRYPTO_ITEMS,
    DEFAULT_CRYPTO_SYMBOLS,
    options.symbols,
    options.unit,
    "crypto symbol",
  );
}
