/**
 * HTTP client and response normalization for Torob's public web API.
 *
 * This is an unofficial, read-only client of the same JSON API the public
 * torob.com site calls. It uses no account, cookie, token, or captcha bypass.
 * Upstream responses are treated as untrusted data: every string is cleaned,
 * every URL is restricted to Torob's own hosts, and nothing is executed.
 */

const SOURCE = "Torob public web API (unofficial)";
const DEFAULT_API_BASE = "https://api.torob.com";
const DEFAULT_CACHE_TTL_MS = 120_000;
const FETCH_TIMEOUT_MS = 15_000;
const MAX_CACHE_ENTRIES = 100;
const MAX_DETAIL_MEMORY = 500;
const MAX_PAGE = 50;

export class TorobError extends Error {
  readonly status: number | null;

  constructor(message: string, status: number | null = null) {
    super(message);
    this.name = "TorobError";
    this.status = status;
  }
}

// ---------------------------------------------------------------- configuration

function apiBase(): string {
  const raw = process.env.TOROB_API_BASE?.trim();
  const base = raw && raw.length > 0 ? raw : DEFAULT_API_BASE;
  return base.replace(/\/+$/, "");
}

// Mutable only so the test suite can run without waiting on real backoff.
let retryDelaysMs: readonly number[] = [500, 1_500];
let cacheTtlMs = DEFAULT_CACHE_TTL_MS;

export function setRetryDelaysForTests(delays: readonly number[]): void {
  retryDelaysMs = [...delays];
}

export function setCacheTtlForTests(ttlMs: number): void {
  cacheTtlMs = ttlMs;
}

interface CacheEntry {
  expiresAt: number;
  retrievedAt: string;
  json: unknown;
}

const cache = new Map<string, CacheEntry>();
// Search responses carry a short-lived search_id that some detail requests
// want. Remembering it makes a prk returned by this server work on its own.
const searchIds = new Map<string, string>();

export function clearCache(): void {
  cache.clear();
  searchIds.clear();
}

// --------------------------------------------------------------------- helpers

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function toLatinDigits(value: string): string {
  return value.replace(/[۰-۹٠-٩]/g, (digit) => {
    const code = digit.charCodeAt(0);
    if (code >= 0x06f0 && code <= 0x06f9) return String(code - 0x06f0);
    return String(code - 0x0660);
  });
}

/** Strip control characters and bidi overrides, keep Persian ZWNJ (U+200C). */
// Built from code points so the source file contains no literal control or
// bidi-override characters.
const CONTROL_AND_BIDI = new RegExp(
  `[${String.fromCharCode(0x00)}-${String.fromCharCode(0x1f)}` +
    `${String.fromCharCode(0x7f)}-${String.fromCharCode(0x9f)}` +
    `${String.fromCharCode(0x061c)}${String.fromCharCode(0x200b)}` +
    `${String.fromCharCode(0x200d)}-${String.fromCharCode(0x200f)}` +
    `${String.fromCharCode(0x202a)}-${String.fromCharCode(0x202e)}` +
    `${String.fromCharCode(0x2060)}` +
    `${String.fromCharCode(0x2066)}-${String.fromCharCode(0x2069)}` +
    `${String.fromCharCode(0xfeff)}]`,
  "g",
);

export function cleanText(value: unknown, max = 300): string | null {
  if (typeof value !== "string" && typeof value !== "number") return null;
  const text = String(value)
    .normalize("NFC")
    .replace(CONTROL_AND_BIDI, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!text) return null;
  return text.length > max ? `${text.slice(0, Math.max(1, max - 3))}...` : text;
}

/** Torob's search index stores نیم‌فاصله as a space. */
export function normalizeQuery(value: string): string {
  let text = value.normalize("NFC");
  for (const code of [0x200c, 0x200d]) {
    text = text.split(String.fromCharCode(code)).join(" ");
  }
  return text.replace(/\s+/g, " ").trim();
}

/** A Toman price from a Persian or Latin string, or null when there is none. */
export function tomanFromText(value: unknown): number | null {
  if (typeof value === "number") {
    return Number.isFinite(value) && value > 0 ? Math.round(value) : null;
  }
  if (typeof value !== "string") return null;
  const match = toLatinDigits(value).match(/\d[\d\s,٬٫.]*/);
  if (!match) return null;
  const digits = match[0].replace(/[^\d]/g, "");
  if (!digits) return null;
  const number = Number.parseInt(digits, 10);
  return Number.isSafeInteger(number) && number > 0 ? number : null;
}

function positiveNumber(value: unknown): number | null {
  if (typeof value === "number") {
    return Number.isFinite(value) && value > 0 ? Math.round(value) : null;
  }
  if (typeof value === "string") return tomanFromText(value);
  return null;
}

/** Scores are decimals, unlike prices; never round them to whole Toman. */
function positiveDecimal(value: unknown): number | null {
  if (typeof value === "number") {
    return Number.isFinite(value) && value > 0 ? value : null;
  }
  if (typeof value === "string" && value.trim() !== "") {
    const number = Number(toLatinDigits(value));
    return Number.isFinite(number) && number > 0 ? number : null;
  }
  return null;
}

function integerOrNull(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value) && value >= 0) {
    return Math.round(value);
  }
  if (typeof value === "string" && /^\d+$/.test(value.trim())) {
    return Number.parseInt(value.trim(), 10);
  }
  return null;
}

/** Only https URLs on torob.com and its subdomains survive. */
function safeTorobUrl(value: unknown, maxLength = 500): string | null {
  const text = cleanText(value, maxLength);
  if (!text) return null;
  try {
    const url = new URL(text);
    if (url.protocol !== "https:" || url.username || url.password || url.port) return null;
    const host = url.hostname.toLowerCase();
    if (host === "torob.com" || host.endsWith(".torob.com")) return url.toString();
    return null;
  } catch {
    return null;
  }
}

function safeImageUrl(value: unknown): string | null {
  return safeTorobUrl(value, 600);
}

/** The shop's stable torob.com page, never an arbitrary caller/upstream URL. */
function shopUrl(shopId: string | null, fallback: unknown): string | null {
  if (shopId) return `https://torob.com/shop/${encodeURIComponent(shopId)}/`;
  const safe = safeTorobUrl(fallback);
  if (!safe) return null;
  try {
    const url = new URL(safe);
    // Torob's own buy-button redirect. Anything else on api.torob.com is not
    // a shop address and its tracking payload is not useful to an agent.
    if (
      url.hostname === "api.torob.com" &&
      !url.pathname.startsWith("/v4/product-page/redirect/")
    ) {
      return null;
    }
  } catch {
    return null;
  }
  return safe;
}

function numericId(value: unknown): string | null {
  const text = cleanText(value, 80);
  return text && /^\d+$/.test(text) ? text : null;
}

// ------------------------------------------------------------- product refs

const PRK_PATTERN = /^[A-Za-z0-9][A-Za-z0-9_-]{3,79}$/;

export function validatePrk(value: string): string | null {
  const text = value.trim();
  return PRK_PATTERN.test(text) ? text : null;
}

/**
 * Extract a prk from a bare id or a torob.com product URL.
 * Only Torob-owned hosts are accepted, so a caller cannot point the fetch
 * somewhere else.
 */
export function extractPrk(value: string): string | null {
  const text = value.trim();
  if (!text) return null;
  if (!text.includes("/") && !text.includes("?") && !text.includes(":")) {
    return validatePrk(text);
  }
  let url: URL;
  try {
    url = new URL(text);
  } catch {
    return null;
  }
  if (url.protocol !== "https:") return null;
  const host = url.hostname.toLowerCase();
  if (host === "api.torob.com") {
    if (!url.pathname.startsWith("/v4/base-product/details/")) return null;
    const prk = url.searchParams.get("prk");
    return prk ? validatePrk(prk) : null;
  }
  if (host !== "torob.com" && host !== "www.torob.com") return null;
  const match = url.pathname.match(/\/p\/([^/?#]+)/);
  if (!match?.[1]) return null;
  try {
    return validatePrk(decodeURIComponent(match[1]));
  } catch {
    return null;
  }
}

/** A product name from the decorative slug in a torob.com product URL. */
export function nameHintFromUrl(value: string): string | null {
  try {
    const url = new URL(value.trim());
    const match = url.pathname.match(/\/p\/[^/]+\/([^/?#]+)/);
    if (!match?.[1]) return null;
    const decoded = decodeURIComponent(match[1]).replace(/-/g, " ");
    return cleanText(decoded, 200);
  } catch {
    return null;
  }
}

export interface ProductRef {
  prk?: string;
  url?: string;
}

interface ResolvedRef {
  prk: string;
  nameHint: string | null;
}

function resolveRef(ref: ProductRef): ResolvedRef {
  const rawPrk = ref.prk?.trim() ?? "";
  const rawUrl = ref.url?.trim() ?? "";
  const prkFromId = rawPrk ? validatePrk(rawPrk) : null;
  const prkFromUrl = rawUrl ? extractPrk(rawUrl) : null;

  if (rawPrk && !prkFromId) {
    throw new TorobError(
      "Invalid prk. Use the product id returned by torob_search_products (for example a UUID-like string).",
    );
  }
  if (rawUrl && !prkFromUrl) {
    throw new TorobError(
      "Invalid product URL. Pass a torob.com product URL such as https://torob.com/p/<prk>/... or a bare prk.",
    );
  }
  if (prkFromId && prkFromUrl && prkFromId !== prkFromUrl) {
    throw new TorobError(
      "The prk and the URL point to different products. Pass only one of them, or make sure both name the same product.",
    );
  }
  const prk = prkFromId ?? prkFromUrl;
  if (!prk) {
    throw new TorobError(
      "Pass a product prk or a torob.com product URL. Run torob_search_products first to find a prk.",
    );
  }
  // A details URL from another tool may already carry a search_id.
  if (rawUrl) rememberSearchId(prk, rawUrl);
  return { prk, nameHint: rawUrl ? nameHintFromUrl(rawUrl) : null };
}

// ------------------------------------------------------------------- HTTP

const CHALLENGE_MESSAGE =
  "Torob answered with a bot challenge (HTTP 490) instead of data. This is not a rate limit and an immediate retry will not clear it. " +
  "Wait 5-30 minutes with no calls, then retry; or open the product on torob.com and share its URL. Some networks are blocked outright by Torob.";

function headers(): Record<string, string> {
  return {
    "User-Agent": "diyar-mcp/torob (+https://github.com/Kia-Karami/Diyar)",
    Accept: "application/json, text/plain, */*",
    "Accept-Language": "fa-IR,fa;q=0.9,en;q=0.8",
    Referer: "https://torob.com/",
    source: "next_desktop",
  };
}

function statusError(status: number): TorobError {
  if (status === 429) {
    return new TorobError(
      "Torob is rate limiting this client (HTTP 429) even after retries. Wait about a minute, then try again.",
      429,
    );
  }
  if (status >= 500) {
    return new TorobError(
      `Torob is temporarily unavailable (HTTP ${status}) after retries. Try again in a few minutes.`,
      status,
    );
  }
  if (status === 404) {
    return new TorobError(
      "Torob returned 404 for this request. Check the product id or URL; run torob_search_products to find a valid prk.",
      404,
    );
  }
  if (status === 400) {
    return new TorobError(
      "Torob rejected the request (HTTP 400). Check the query or product id and try again.",
      400,
    );
  }
  if (status === 403) {
    return new TorobError(
      "Torob refused the request (HTTP 403). The public API may be blocking this client; wait and retry, or check torob.com.",
      403,
    );
  }
  return new TorobError(
    `Torob returned HTTP ${status}. Try again later or check torob.com.`,
    status,
  );
}

async function fetchWithRetry(url: string): Promise<{ json: unknown; retrievedAt: string }> {
  const retries = retryDelaysMs.length;
  for (let attempt = 0; ; attempt += 1) {
    let response: Response;
    try {
      response = await fetch(url, {
        headers: headers(),
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
        redirect: "follow",
      });
    } catch (error) {
      const detail =
        error instanceof Error && error.name === "TimeoutError" ? "timed out" : "failed";
      throw new TorobError(
        `Could not reach Torob (the request ${detail}). Check your connection, then try again.`,
      );
    }

    const text = await response.text();

    if (
      response.status === 490 ||
      /arcaptcha|آیا شما یک ربات|ربات هستید/i.test(text.slice(0, 2_000))
    ) {
      throw new TorobError(CHALLENGE_MESSAGE, 490);
    }

    const retryable = response.status === 429 || (response.status >= 500 && response.status <= 599);
    if (retryable) {
      if (attempt < retries) {
        await sleep(retryDelaysMs[attempt] ?? 0);
        continue;
      }
      throw statusError(response.status);
    }

    if (!response.ok) throw statusError(response.status);

    let json: unknown;
    try {
      json = JSON.parse(text);
    } catch {
      throw new TorobError(
        `Torob returned a malformed or non-JSON response (HTTP ${response.status}). The public API may have changed; retry later or check torob.com.`,
        response.status,
      );
    }

    return { json, retrievedAt: new Date().toISOString() };
  }
}

interface JsonResult {
  json: unknown;
  retrievedAt: string;
  sourceUrl: string;
}

async function getJson(path: string, params?: Record<string, string>): Promise<JsonResult> {
  const base = apiBase();
  const url = new URL(path, `${base}/`);
  if (params) {
    for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value);
  }
  const key = url.toString();
  const now = Date.now();
  const cached = cache.get(key);
  if (cached && cached.expiresAt > now) {
    return {
      json: cached.json,
      retrievedAt: cached.retrievedAt,
      sourceUrl: `${base}${path.startsWith("/") ? path : `/${path}`}`,
    };
  }

  const fetched = await fetchWithRetry(key);

  if (cache.size >= MAX_CACHE_ENTRIES) {
    const oldest = cache.keys().next();
    if (!oldest.done) cache.delete(oldest.value);
  }
  cache.set(key, {
    expiresAt: Date.now() + cacheTtlMs,
    retrievedAt: fetched.retrievedAt,
    json: fetched.json,
  });

  return {
    json: fetched.json,
    retrievedAt: fetched.retrievedAt,
    sourceUrl: `${base}${path.startsWith("/") ? path : `/${path}`}`,
  };
}

// --------------------------------------------------------------- projections

export interface PriceRange {
  /** Cheapest price in Toman, or null when none is known. */
  min_toman: number | null;
  /** Dearest price in Toman, or null when Torob only sends a floor. */
  max_toman: number | null;
  /** Torob's own Persian price text, kept verbatim. */
  raw: string | null;
  /** True only when both ends are known and differ. */
  is_range: boolean;
  /** True when Torob says «از» ("from"): a floor, not a fixed price. */
  is_from: boolean;
}

export interface SearchProduct {
  prk: string;
  title: string | null;
  price: PriceRange;
  /** Number of shops, parsed from Torob's «در N فروشگاه» line. */
  seller_count: number | null;
  /** Torob's own shop-count text, kept verbatim. */
  seller_count_text: string | null;
  /** Torob's own stock label, e.g. «کارکرده» for a used item. */
  stock_status: string | null;
  image_url: string | null;
  url: string;
}

export interface Spec {
  group: string | null;
  key: string;
  value: string;
}

export interface Offer {
  shop_name: string;
  shop_id: string | null;
  city: string | null;
  price_toman: number | null;
  price_raw: string | null;
  available: boolean;
  url: string | null;
  channel: "online" | "in_person";
  is_cheapest: boolean;
  is_ad: boolean;
  score: number | null;
  votes: number | null;
  price_unreliable: boolean;
  last_price_change_date: string | null;
  /** In-person only: whether the shop is open now. Null for online offers. */
  shop_open: boolean | null;
}

export interface ProductSummary {
  prk: string;
  title: string | null;
  price_range: PriceRange;
  seller_count: number;
  url: string;
  image_url: string | null;
}

export interface ProductDetails extends ProductSummary {
  category: { path: string[]; ids: string[] } | null;
  specs: Spec[];
  specs_truncated: boolean;
  in_person_seller_count: number;
  available: boolean | null;
  source: string;
  source_url: string;
  retrieved_at: string;
}

export interface SearchResult {
  query: string;
  page: number;
  total_matches: number;
  has_next_page: boolean;
  products: SearchProduct[];
  spellcheck: { corrected: string; original: string } | null;
  note?: string;
  source: string;
  source_url: string;
  retrieved_at: string;
}

export interface CompareResult {
  product: ProductSummary;
  offers: Offer[];
  offer_count: number;
  online_offer_count: number;
  in_person_offer_count: number;
  cheapest_offer: Offer | null;
  price_spread_toman: number | null;
  note?: string;
  source: string;
  source_url: string;
  retrieved_at: string;
}

export interface SuggestionsResult {
  query: string;
  suggestions: string[];
  dropped_business_profiles: number;
  note?: string;
  source: string;
  source_url: string;
  retrieved_at: string;
}

function makePriceRange(minValue: unknown, maxValue: unknown, textValue: unknown): PriceRange {
  let min = positiveNumber(minValue);
  if (min === null) min = tomanFromText(textValue);
  let max = positiveNumber(maxValue);
  if (max !== null && min !== null && max <= min) max = null;
  const raw = cleanText(textValue, 100);
  return {
    min_toman: min,
    max_toman: max,
    raw,
    is_range: min !== null && max !== null && max > min,
    is_from: raw !== null && /^از\s/.test(raw),
  };
}

/** Torob puts the shop count in `shop_text` as «در ۱۷۱ فروشگاه». */
function sellerCountFrom(value: unknown): number | null {
  const text = cleanText(value, 120);
  if (!text) return null;
  const latin = toLatinDigits(text).replace(/[٬,]/g, "");
  const match = latin.match(/(\d+)\s*فروشگاه/);
  if (!match?.[1]) return null;
  const count = Number.parseInt(match[1], 10);
  return Number.isSafeInteger(count) && count >= 0 ? count : null;
}

function rememberSearchId(prk: string, moreInfoUrl: unknown): void {
  const text = cleanText(moreInfoUrl, 1_000);
  if (!text) return;
  try {
    const url = new URL(text);
    if (url.hostname !== "api.torob.com" || !url.pathname.startsWith("/v4/base-product/details/")) {
      return;
    }
    const searchId = url.searchParams.get("search_id");
    if (!searchId) return;
    if (searchIds.size >= MAX_DETAIL_MEMORY) {
      const oldest = searchIds.keys().next();
      if (!oldest.done) searchIds.delete(oldest.value);
    }
    searchIds.set(prk, searchId);
  } catch {
    // A broken link costs one extra request, never a failed search.
  }
}

function mapSearchRow(value: unknown): SearchProduct | null {
  const row = asRecord(value);
  if (!row) return null;
  const prk = cleanText(row.random_key ?? row.prk, 80);
  if (!prk || !validatePrk(prk)) return null;
  rememberSearchId(prk, row.more_info_url);
  const price = makePriceRange(
    row.price ?? row.min_price,
    row.price_max ?? row.max_price,
    row.price_text ?? row.price_string,
  );
  return {
    prk,
    title: cleanText(row.name1 ?? row.name ?? row.name2, 240),
    price,
    seller_count:
      integerOrNull(
        row.shop_count ?? row.shops_count ?? row.base_product_shops_count ?? row.seller_count,
      ) ?? sellerCountFrom(row.shop_text),
    seller_count_text: cleanText(row.shop_text, 120),
    stock_status: cleanText(row.stock_status, 60),
    image_url: safeImageUrl(row.image_url),
    url: `https://torob.com/p/${encodeURIComponent(prk)}/`,
  };
}

function mapCategory(raw: Record<string, unknown>): { path: string[]; ids: string[] } | null {
  const crumbs = Array.isArray(raw.breadcrumbs) ? raw.breadcrumbs : [];
  const path: string[] = [];
  const ids: string[] = [];
  for (const crumb of crumbs) {
    const row = asRecord(crumb);
    if (!row) continue;
    const id = cleanText(row.cat_id ?? row.id, 40);
    const title = cleanText(row.title, 120);
    // The first crumb is always Torob itself.
    if (!title || id === "0") continue;
    if (id) ids.push(id);
    path.push(title);
  }
  if (path.length === 0) {
    const fallback = asRecord(raw.torob_category);
    const title = fallback ? cleanText(fallback.title, 120) : null;
    if (title) path.push(title);
    const id = fallback ? cleanText(fallback.cat_id ?? fallback.id, 40) : null;
    if (id) ids.push(id);
  }
  return path.length > 0 ? { path, ids } : null;
}

const SPEC_GROUP_MARKER = "title";
const SPEC_CAP = 40;

function specValue(value: unknown): string | null {
  if (Array.isArray(value)) {
    const parts = value
      .map((item) => cleanText(item, 160))
      .filter((item): item is string => Boolean(item));
    return parts.length > 0 ? parts.join("، ") : null;
  }
  if (typeof value === "string" || typeof value === "number") {
    const text = cleanText(value, 200);
    return text && text !== SPEC_GROUP_MARKER ? text : null;
  }
  return null;
}

function mapSpecs(raw: Record<string, unknown>): { items: Spec[]; truncated: boolean } {
  const all: Spec[] = [];

  const keySpecs = Array.isArray(raw.key_specs) ? raw.key_specs : [];
  for (const block of keySpecs) {
    const row = asRecord(block);
    if (!row) continue;
    const group = cleanText(row.header, 100);
    const items = Array.isArray(row.items) ? row.items : [];
    for (const entry of items) {
      const item = asRecord(entry);
      if (!item) continue;
      const key = cleanText(item.key ?? item.title, 100);
      const value = specValue(item.value);
      if (key && value) all.push({ group, key, value });
    }
  }

  const structural = asRecord(raw.structural_specs);
  const headers = structural && Array.isArray(structural.headers) ? structural.headers : [];
  for (const block of headers) {
    const row = asRecord(block);
    if (!row) continue;
    const group = cleanText(row.header, 100);
    const specs = asRecord(row.specs);
    if (!specs) continue;
    for (const [key, value] of Object.entries(specs)) {
      const text = specValue(value);
      if (text) all.push({ group, key: cleanText(key, 100) ?? key, value: text });
    }
  }

  return { items: all.slice(0, SPEC_CAP), truncated: all.length > SPEC_CAP };
}

function mapOnlineOffers(raw: Record<string, unknown>): Offer[] {
  const info = asRecord(raw.products_info);
  const list = info && Array.isArray(info.result) ? info.result : [];
  const offers: Offer[] = [];
  for (const entry of list) {
    const row = asRecord(entry);
    if (!row) continue;
    const shopName = cleanText(row.shop_name, 120);
    if (!shopName) continue;
    const price = positiveNumber(row.price) ?? tomanFromText(row.price_text ?? row.price_string);
    const shopId = numericId(row.shop_id);
    const score = positiveDecimal(row.shop_score);
    offers.push({
      shop_name: shopName,
      shop_id: shopId,
      city: cleanText(row.shop_name2, 80),
      price_toman: price,
      price_raw:
        cleanText(row.price_text ?? row.price_string, 100) ?? (price ? `${price} تومان` : null),
      available: typeof row.availability === "boolean" ? row.availability : price !== null,
      url: shopUrl(shopId, row.page_url),
      channel: "online",
      is_cheapest: false,
      is_ad: row.is_adv === true,
      score: score !== null ? Math.round(score * 10) / 10 : null,
      votes: integerOrNull(row.shop_votes_count),
      price_unreliable: row.is_price_unreliable === true,
      last_price_change_date: cleanText(row.last_price_change_date, 80),
      shop_open: null,
    });
  }
  return offers;
}

function mapInPersonOffers(raw: Record<string, unknown>): Offer[] {
  const info = asRecord(raw.products_in_store_info);
  const list = info && Array.isArray(info.result) ? info.result : [];
  const offers: Offer[] = [];
  for (const entry of list) {
    const row = asRecord(entry);
    if (!row) continue;
    const shopName = cleanText(row.shop_name, 120);
    if (!shopName) continue;
    const price = positiveNumber(row.price) ?? tomanFromText(row.price_text);
    const shopId = numericId(row.shop_id);
    const score = positiveDecimal(row.score);
    offers.push({
      shop_name: shopName,
      shop_id: shopId,
      city: cleanText(row.city, 80),
      price_toman: price,
      price_raw: cleanText(row.price_text, 100) ?? (price ? `${price} تومان` : null),
      // A listed in-person price is what Torob knows; `is_open` says whether
      // the shop is open now, which is a different fact.
      available: price !== null,
      url: shopUrl(shopId, row.url ?? row.page_url),
      channel: "in_person",
      is_cheapest: false,
      is_ad: false,
      score: score !== null ? Math.round(score * 10) / 10 : null,
      votes: null,
      price_unreliable: row.price_unreliable === true,
      last_price_change_date: cleanText(row.last_price_change_date, 80),
      shop_open: typeof row.is_open === "boolean" ? row.is_open : null,
    });
  }
  return offers;
}

function sortOffers(offers: Offer[]): Offer[] {
  return offers.slice().sort((left, right) => {
    if (left.available !== right.available) return left.available ? -1 : 1;
    const leftPrice = left.price_toman ?? Number.POSITIVE_INFINITY;
    const rightPrice = right.price_toman ?? Number.POSITIVE_INFINITY;
    if (leftPrice !== rightPrice) return leftPrice - rightPrice;
    return left.shop_name.localeCompare(right.shop_name, "fa");
  });
}

function projectSummary(prk: string, raw: Record<string, unknown>): ProductSummary {
  const price = makePriceRange(
    raw.min_price ?? raw.price,
    raw.max_price ?? raw.price_max,
    raw.price_text,
  );
  const info = asRecord(raw.products_info);
  const offers = info && Array.isArray(info.result) ? info.result : [];
  return {
    prk,
    title: cleanText(raw.name1 ?? raw.name ?? raw.name2, 240),
    price_range: price,
    seller_count: offers.length,
    url: `https://torob.com/p/${encodeURIComponent(prk)}/`,
    image_url: safeImageUrl(raw.image_url),
  };
}

// ---------------------------------------------------------------- endpoints

async function fetchDetails(
  prk: string,
): Promise<{ json: unknown; retrievedAt: string; sourceUrl: string }> {
  const params: Record<string, string> = { prk };
  const searchId = searchIds.get(prk);
  if (searchId) params.search_id = searchId;
  return getJson("/v4/base-product/details/", params);
}

async function fetchDetailsWithFallback(
  prk: string,
  nameHint: string | null,
): Promise<{ json: unknown; retrievedAt: string; sourceUrl: string }> {
  try {
    return await fetchDetails(prk);
  } catch (error) {
    // Some products need the search_id that only a search response carries.
    // If the caller gave us a URL slug, search that name once and retry.
    if (!(error instanceof TorobError) || (error.status !== 400 && error.status !== 404)) {
      throw error;
    }
    if (!nameHint) {
      throw new TorobError(
        `${error.message} If you only have a prk, run torob_search_products for the product name first, then retry.`,
        error.status,
      );
    }
    const search = await getJson("/v4/base-product/search/", {
      q: normalizeQuery(nameHint),
      page: "0",
      size: "20",
      sort: "",
      source: "next_desktop",
    });
    const searchRaw = asRecord(search.json);
    const rows = searchRaw && Array.isArray(searchRaw.results) ? searchRaw.results : [];
    const match = rows
      .map((row) => {
        const record = asRecord(row);
        return record ? { record, prk: cleanText(record.random_key ?? record.prk, 80) } : null;
      })
      .find((row) => row?.prk === prk);
    if (!match) {
      throw new TorobError(
        `${error.message} Torob could not resolve this product from its URL either. Search torob_search_products by name and use the returned prk.`,
        error.status,
      );
    }
    rememberSearchId(prk, match.record.more_info_url);
    return fetchDetails(prk);
  }
}

export async function searchProducts(query: string, page = 1): Promise<SearchResult> {
  const q = normalizeQuery(query);
  if (!q) {
    throw new TorobError(
      "Query is empty. Pass a product name or model, for example «گوشی سامسونگ A55».",
    );
  }
  const safePage = Number.isInteger(page) && page > 0 ? Math.min(page, MAX_PAGE) : 1;
  const result = await getJson("/v4/base-product/search/", {
    q,
    page: String(safePage - 1),
    size: "20",
    sort: "",
    source: "next_desktop",
  });
  const raw = asRecord(result.json) ?? {};
  const rows = Array.isArray(raw.results) ? raw.results : [];
  const products = rows
    .map(mapSearchRow)
    .filter((product): product is SearchProduct => product !== null);

  const spellcheck = asRecord(raw.spellcheck);
  const corrected = spellcheck ? cleanText(spellcheck.corrected_query, 200) : null;

  return {
    query: q,
    page: safePage,
    total_matches: integerOrNull(raw.count) ?? products.length,
    has_next_page: typeof raw.next === "string" && raw.next.length > 0,
    products,
    spellcheck: corrected
      ? { corrected, original: cleanText(spellcheck?.initial_query, 200) ?? q }
      : null,
    ...(products.length === 0
      ? {
          note: "Torob returned no products for this query. Try a shorter or differently spelled query, remove the نیم‌فاصله, or use torob_get_suggestions.",
        }
      : {}),
    source: SOURCE,
    source_url: result.sourceUrl,
    retrieved_at: result.retrievedAt,
  };
}

export async function getProduct(ref: ProductRef): Promise<ProductDetails> {
  const { prk, nameHint } = resolveRef(ref);
  const result = await fetchDetailsWithFallback(prk, nameHint);
  const raw = asRecord(result.json) ?? {};
  const summary = projectSummary(prk, raw);
  const specs = mapSpecs(raw);
  const info = asRecord(raw.products_in_store_info);
  const inPersonCount =
    info && Array.isArray(info.result) ? info.result.length : (integerOrNull(info?.count) ?? 0);

  return {
    ...summary,
    category: mapCategory(raw),
    specs: specs.items,
    specs_truncated: specs.truncated,
    in_person_seller_count: inPersonCount,
    available: typeof raw.availability === "boolean" ? raw.availability : null,
    source: SOURCE,
    source_url: result.sourceUrl,
    retrieved_at: result.retrievedAt,
  };
}

export async function comparePrices(ref: ProductRef): Promise<CompareResult> {
  const { prk, nameHint } = resolveRef(ref);
  const result = await fetchDetailsWithFallback(prk, nameHint);
  const raw = asRecord(result.json) ?? {};
  const online = mapOnlineOffers(raw);
  const inPerson = mapInPersonOffers(raw);
  const offers = sortOffers([...online, ...inPerson]);
  const cheapest = offers.find((offer) => offer.available && offer.price_toman !== null);
  if (cheapest) cheapest.is_cheapest = true;

  const availablePrices = offers
    .filter((offer) => offer.available && offer.price_toman !== null)
    .map((offer) => offer.price_toman as number);
  const spread =
    availablePrices.length > 0 ? Math.max(...availablePrices) - Math.min(...availablePrices) : null;

  return {
    product: projectSummary(prk, raw),
    offers,
    offer_count: offers.length,
    online_offer_count: online.length,
    in_person_offer_count: inPerson.length,
    cheapest_offer: cheapest ?? null,
    price_spread_toman: spread,
    ...(offers.length === 0
      ? {
          note: "Torob returned no seller offers for this product right now. Try again later, or check the product on torob.com.",
        }
      : {}),
    source: SOURCE,
    source_url: result.sourceUrl,
    retrieved_at: result.retrievedAt,
  };
}

const NON_PRODUCT_SUGGESTION_TYPES = new Set(["business_profile_query"]);

export async function getSuggestions(query: string): Promise<SuggestionsResult> {
  const q = normalizeQuery(query);
  if (!q) {
    throw new TorobError("Query is empty. Pass part of a product name, for example «قاب گوشی».");
  }
  const result = await getJson("/suggestion2/", { q, source: "next_desktop" });
  const record = asRecord(result.json);
  const list = Array.isArray(result.json)
    ? result.json
    : record && Array.isArray(record.results)
      ? record.results
      : [];

  const seen = new Set<string>();
  const suggestions: string[] = [];
  let dropped = 0;
  for (const entry of list) {
    const row = asRecord(entry);
    if (row && NON_PRODUCT_SUGGESTION_TYPES.has(String(row.suggestion_type ?? ""))) {
      dropped += 1;
      continue;
    }
    const text =
      typeof entry === "string"
        ? cleanText(entry, 120)
        : cleanText(row?.text ?? row?.query ?? row?.value, 120);
    if (!text || seen.has(text)) continue;
    seen.add(text);
    suggestions.push(text);
    if (suggestions.length >= 10) break;
  }

  return {
    query: q,
    suggestions,
    dropped_business_profiles: dropped,
    ...(suggestions.length === 0
      ? { note: "Torob returned no suggestions. Pass the query to torob_search_products as-is." }
      : {}),
    source: SOURCE,
    source_url: result.sourceUrl,
    retrieved_at: result.retrievedAt,
  };
}
