/**
 * HTTP client and response normalization for Basalam's public web API.
 *
 * This is an unofficial, read-only client of the same JSON API the public
 * basalam.com site calls. It uses no account, cookie, token, or captcha bypass.
 * Upstream responses are treated as untrusted data: every string is cleaned,
 * every URL is restricted to Basalam's own hosts, and nothing is executed.
 *
 * Basalam stores prices in Rial. Results expose Toman (`price.toman`) and keep
 * the untouched upstream value as a string (`price.raw`), labeled with Rial.
 */

const SOURCE = "Basalam public web API (unofficial)";
const DEFAULT_API_BASE = "https://services.basalam.com";
const SITE_BASE = "https://basalam.com";
export const CACHE_TTL_MS = 60_000;
const FETCH_TIMEOUT_MS = 15_000;
const MAX_RESPONSE_CHARS = 5_000_000;
const MAX_CACHE_ENTRIES = 100;
const MAX_CATEGORY_SEARCH_DEPTH = 12;
const MAX_SEARCH_PAGE = 50;
const MAX_SEARCH_PAGE_SIZE = 48;
const SEARCH_TOTAL_CAP = 10_000;
const MAX_ATTRIBUTES = 40;
const MAX_IMAGES = 8;
const MAX_CATEGORY_NODES = 500;

export class BasalamError extends Error {
  readonly status: number | null;

  constructor(message: string, status: number | null = null) {
    super(message);
    this.name = "BasalamError";
    this.status = status;
  }
}

// ---------------------------------------------------------------- configuration

function apiBase(): string {
  const raw = process.env.BASALAM_API_BASE?.trim();
  const base = raw && raw.length > 0 ? raw : DEFAULT_API_BASE;
  return base.replace(/\/+$/, "");
}

// Mutable only so the test suite can run without waiting on real backoff.
let retryDelaysMs: readonly number[] = [500, 1_500];
let cacheTtlMs = CACHE_TTL_MS;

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

export function clearCache(): void {
  cache.clear();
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

function normalizedText(value: unknown): string | null {
  if (typeof value !== "string" && typeof value !== "number") return null;
  const text = String(value)
    .normalize("NFC")
    .replace(CONTROL_AND_BIDI, " ")
    .replace(/\s+/g, " ")
    .trim();
  return text.length > 0 ? text : null;
}

export function cleanText(value: unknown, max = 300): string | null {
  const text = normalizedText(value);
  if (!text) return null;
  return text.length > max ? `${text.slice(0, Math.max(1, max - 3))}...` : text;
}

function cleanLongText(value: unknown, max: number): { text: string | null; truncated: boolean } {
  const text = normalizedText(value);
  if (!text) return { text: null, truncated: false };
  if (text.length <= max) return { text, truncated: false };
  return { text: text.slice(0, max), truncated: true };
}

export function normalizeQuery(value: string): string {
  return value.normalize("NFC").replace(CONTROL_AND_BIDI, " ").replace(/\s+/g, " ").trim();
}

/**
 * Canonical numeric id (product or vendor): digits only, positive, and within
 * JavaScript's safe integer range so URL building never changes the id.
 */
function canonicalPositiveId(value: string): string | null {
  const text = value.trim();
  if (!/^\d{1,16}$/.test(text)) return null;
  const id = Number(text);
  return Number.isSafeInteger(id) && id > 0 ? String(id) : null;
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

function positiveIntegerOrNull(value: unknown): number | null {
  const number = integerOrNull(value);
  return number !== null && number > 0 ? number : null;
}

function decimalOrNull(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value) && value >= 0) return value;
  if (typeof value === "string" && value.trim() !== "") {
    const number = Number(toLatinDigits(value));
    return Number.isFinite(number) && number >= 0 ? number : null;
  }
  return null;
}

/** Only https URLs on basalam.com and its subdomains survive, without tracking. */
function safeBasalamUrl(value: unknown, maxLength = 700): string | null {
  const text = cleanText(value, maxLength);
  if (!text) return null;
  try {
    const url = new URL(text);
    if (url.protocol !== "https:" || url.username || url.password || url.port) return null;
    const host = url.hostname.toLowerCase();
    if (host !== "basalam.com" && !host.endsWith(".basalam.com")) return null;
    url.search = "";
    url.hash = "";
    return url.toString();
  } catch {
    return null;
  }
}

function imageFrom(value: unknown): string | null {
  if (typeof value === "string") return safeBasalamUrl(value);
  const record = asRecord(value);
  if (!record) return null;
  const keys = [
    "large",
    "LARGE",
    "medium",
    "MEDIUM",
    "small",
    "SMALL",
    "extra_small",
    "EXTRA_SMALL",
    "url",
  ];
  for (const key of keys) {
    const url = safeBasalamUrl(record[key]);
    if (url) return url;
  }
  return null;
}

function siteProductUrl(id: number): string {
  return `${SITE_BASE}/p/${id}`;
}

function siteSellerUrl(identifier: string): string {
  return `${SITE_BASE}/${encodeURIComponent(identifier)}`;
}

// ---------------------------------------------------------------- money

export interface Money {
  /** Price in Toman (Basalam's Rial value divided by 10), or null. */
  toman: number | null;
  /** Basalam's raw value in Rial, or null. */
  rial: number | null;
  /** The untouched upstream value as a string, or null. */
  raw: string | null;
}

function rialFrom(value: unknown): number | null {
  // Zero is a valid price (for example a free sample); negatives are not.
  return integerOrNull(value);
}

export function moneyFromRial(value: unknown): Money {
  const rial = rialFrom(value);
  if (rial === null) return { toman: null, rial: null, raw: null };
  const raw = typeof value === "string" ? value.trim() : String(rial);
  return { toman: Math.round(rial / 10), rial, raw };
}

function secondaryMoney(value: unknown, selling: Money): Money | null {
  if (value === null || value === undefined) return null;
  const money = moneyFromRial(value);
  if (money.rial === null || money.rial === selling.rial) return null;
  return money;
}

function discountPercent(selling: Money, primary: Money | null): number | null {
  if (primary?.toman == null || selling.toman == null || primary.toman <= selling.toman) {
    return null;
  }
  return Math.round(((primary.toman - selling.toman) / primary.toman) * 100);
}

// ------------------------------------------------------------------- HTTP

function headers(): Record<string, string> {
  return {
    "User-Agent": "diyar-mcp/basalam (+https://github.com/Kia-Karami/Diyar)",
    Accept: "application/json, text/plain, */*",
    "Accept-Language": "fa-IR,fa;q=0.9,en;q=0.8",
    Referer: "https://basalam.com/",
  };
}

function statusError(status: number): BasalamError {
  if (status === 429) {
    return new BasalamError(
      "Basalam is rate limiting this client (HTTP 429) even after retries. Wait about a minute, then try again.",
      429,
    );
  }
  if (status >= 500) {
    return new BasalamError(
      `Basalam is temporarily unavailable (HTTP ${status}) after retries. Try again in a few minutes.`,
      status,
    );
  }
  if (status === 404) {
    return new BasalamError(
      "Basalam returned 404 for this request. Check the product or seller id; run basalam_search_products to find a valid id.",
      404,
    );
  }
  if (status === 401 || status === 403) {
    return new BasalamError(
      `Basalam refused the request (HTTP ${status}). This server only uses public endpoints and cannot sign in; wait and retry, or check basalam.com.`,
      status,
    );
  }
  if (status === 422) {
    return new BasalamError(
      "Basalam rejected the request (HTTP 422). Check the id or identifier and try again.",
      422,
    );
  }
  return new BasalamError(
    `Basalam returned HTTP ${status}. Try again later or check basalam.com.`,
    status,
  );
}

interface FetchedJson {
  json: unknown;
  retrievedAt: string;
}

async function fetchWithRetry(url: string): Promise<FetchedJson> {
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
      throw new BasalamError(
        `Could not reach Basalam (the request ${detail}). Check your connection, then try again.`,
      );
    }

    const text = await response.text();
    const retryable = response.status === 429 || (response.status >= 500 && response.status <= 599);
    if (retryable) {
      if (attempt < retries) {
        await sleep(retryDelaysMs[attempt] ?? 0);
        continue;
      }
      throw statusError(response.status);
    }

    if (!response.ok) throw statusError(response.status);

    if (text.length > MAX_RESPONSE_CHARS) {
      throw new BasalamError(
        "Basalam returned a response too large to process safely. Try a narrower request, or check basalam.com directly.",
        response.status,
      );
    }

    let json: unknown;
    try {
      json = JSON.parse(text);
    } catch {
      throw new BasalamError(
        `Basalam returned a malformed or non-JSON response (HTTP ${response.status}). The public API may have changed; retry later or check basalam.com.`,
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
    return { json: cached.json, retrievedAt: cached.retrievedAt, sourceUrl: key };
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

  return { json: fetched.json, retrievedAt: fetched.retrievedAt, sourceUrl: key };
}

function malformed(what: string): BasalamError {
  return new BasalamError(
    `Basalam returned an unexpected ${what} response. The public API may have changed; retry later or check basalam.com.`,
  );
}

// --------------------------------------------------------------- search

export interface SellerRef {
  id: number | null;
  identifier: string | null;
  title: string | null;
}

export interface SearchProduct {
  id: number;
  title: string | null;
  price: Money;
  primary_price: Money | null;
  discount_percent: number | null;
  vendor: SellerRef | null;
  category: { id: number | null; title: string | null } | null;
  rating: { average: number | null; count: number };
  stock: number | null;
  available: boolean | null;
  image_url: string | null;
  url: string;
}

export interface SearchResult {
  query: string;
  page: number;
  page_size: number;
  from: number;
  total_matches: number;
  total_matches_capped: boolean;
  has_next_page: boolean;
  products: SearchProduct[];
  note?: string;
  source: string;
  source_url: string;
  retrieved_at: string;
}

function sellerRefFrom(value: unknown): SellerRef | null {
  const record = asRecord(value);
  if (!record) return null;
  return {
    id: integerOrNull(record.id),
    identifier: cleanText(record.identifier, 80),
    title: cleanText(record.title ?? record.name, 200),
  };
}

function searchRating(value: unknown): { average: number | null; count: number } {
  const record = asRecord(value);
  const count = integerOrNull(record?.count) ?? 0;
  const average = decimalOrNull(record?.average);
  return { average: count > 0 ? average : null, count };
}

function mapSearchProduct(value: unknown): SearchProduct | null {
  const row = asRecord(value);
  if (!row) return null;
  const id = positiveIntegerOrNull(row.id);
  if (!id) return null;
  const price = moneyFromRial(row.price);
  const primary = secondaryMoney(row.primaryPrice, price);
  return {
    id,
    title: cleanText(row.name, 300),
    price,
    primary_price: primary,
    discount_percent: discountPercent(price, primary),
    vendor: sellerRefFrom(row.vendor),
    category: {
      id: positiveIntegerOrNull(row.new_categoryId ?? row.categoryId),
      title: cleanText(row.categoryTitle, 150),
    },
    rating: searchRating(row.rating),
    stock: integerOrNull(row.stock),
    available:
      typeof row.IsAvailable === "boolean"
        ? row.IsAvailable
        : typeof row.IsSaleable === "boolean"
          ? row.IsSaleable
          : null,
    image_url: imageFrom(row.photo),
    url: siteProductUrl(id),
  };
}

export async function searchProducts(
  query: string,
  page = 1,
  pageSize = 12,
): Promise<SearchResult> {
  const q = normalizeQuery(query);
  if (!q) {
    throw new BasalamError(
      "Query is empty. Pass a product name in Persian or English, for example «گوشی سامسونگ A55».",
    );
  }
  const safePage = Number.isInteger(page) && page > 0 ? Math.min(page, MAX_SEARCH_PAGE) : 1;
  const safeSize =
    Number.isInteger(pageSize) && pageSize > 0 ? Math.min(pageSize, MAX_SEARCH_PAGE_SIZE) : 12;
  const from = (safePage - 1) * safeSize;
  const result = await getJson("/web/v1/search/product/search", {
    q,
    from: String(from),
    size: String(safeSize),
  });
  const raw = asRecord(result.json);
  if (!raw || !Array.isArray(raw.products)) throw malformed("search");

  const products = raw.products
    .map(mapSearchProduct)
    .filter((product): product is SearchProduct => product !== null);
  const meta = asRecord(raw.meta);
  const count = integerOrNull(meta?.count) ?? products.length;
  const total = Math.min(count, SEARCH_TOTAL_CAP);
  const hasNextPage = products.length > 0 && from + products.length < total;

  return {
    query: q,
    page: safePage,
    page_size: safeSize,
    from,
    total_matches: count,
    total_matches_capped: count >= SEARCH_TOTAL_CAP,
    has_next_page: hasNextPage,
    products,
    ...(products.length === 0
      ? {
          note: "Basalam returned no products for this query. Try a shorter query, a different spelling, or a more general product name.",
        }
      : {}),
    source: SOURCE,
    source_url: result.sourceUrl,
    retrieved_at: result.retrievedAt,
  };
}

// --------------------------------------------------------------- product

const PRODUCT_ID_PATTERN = /^\d{1,20}$/;

export function extractProductId(value: string): string | null {
  const text = value.trim();
  if (!text) return null;
  if (PRODUCT_ID_PATTERN.test(text)) return canonicalPositiveId(text);
  let url: URL;
  try {
    url = new URL(text);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" || url.username || url.password) return null;
  const host = url.hostname.toLowerCase();
  if (host !== "basalam.com" && host !== "www.basalam.com") return null;
  const match = url.pathname.match(/\/p\/(\d{1,20})(?:\/|$)/);
  if (match?.[1]) return canonicalPositiveId(match[1]);
  const nested = url.pathname.match(/\/product\/(\d{1,20})(?:\/|$)/);
  if (nested?.[1]) return canonicalPositiveId(nested[1]);
  return null;
}

export interface ProductRef {
  id?: string;
  url?: string;
}

function resolveProductId(ref: ProductRef): string {
  const rawId = ref.id?.trim() ?? "";
  const rawUrl = ref.url?.trim() ?? "";
  const idFromId = rawId ? extractProductId(rawId) : null;
  const idFromUrl = rawUrl ? extractProductId(rawUrl) : null;

  if (rawId && !idFromId) {
    throw new BasalamError(
      "Invalid product id. Pass the numeric id returned by basalam_search_products, for example 68334896.",
    );
  }
  if (rawUrl && !idFromUrl) {
    throw new BasalamError(
      "Invalid product URL. Pass a basalam.com product URL such as https://basalam.com/p/68334896, or a numeric id.",
    );
  }
  if (idFromId && idFromUrl && idFromId !== idFromUrl) {
    throw new BasalamError(
      "The id and the URL point to different products. Pass only one of them, or make sure both name the same product.",
    );
  }
  const id = idFromId ?? idFromUrl;
  if (!id) {
    throw new BasalamError(
      "Pass a numeric product id or a basalam.com product URL. Run basalam_search_products first to find an id.",
    );
  }
  return id;
}

export interface ProductAttribute {
  key: string;
  value: string;
}

export interface ProductDetails {
  id: number;
  title: string | null;
  description: string | null;
  description_truncated: boolean;
  price: Money;
  primary_price: Money | null;
  discount_percent: number | null;
  available: boolean | null;
  saleable: boolean | null;
  stock: number | null;
  rating: { average: number | null; count: number };
  sales_count: number | null;
  view_count: number | null;
  category: {
    id: number | null;
    title: string | null;
    parent_id: number | null;
    parent_title: string | null;
  } | null;
  category_path: string[];
  category_ids: number[];
  attributes: ProductAttribute[];
  attributes_truncated: boolean;
  images: string[];
  vendor: SellerRef | null;
  created_at: string | null;
  updated_at: string | null;
  url: string;
  source: string;
  source_url: string;
  retrieved_at: string;
}

function mapProductCategory(raw: Record<string, unknown>): ProductDetails["category"] {
  const category = asRecord(raw.category);
  if (!category) return null;
  const parent = asRecord(category.parent);
  return {
    id: positiveIntegerOrNull(category.id),
    title: cleanText(category.title, 150),
    parent_id: integerOrNull(category.parent_id) ?? positiveIntegerOrNull(parent?.id),
    parent_title: cleanText(parent?.title, 150),
  };
}

function attributeItems(record: Record<string, unknown>): ProductAttribute[] {
  const items: ProductAttribute[] = [];
  const attributes = Array.isArray(record.attributes) ? record.attributes : [];
  for (const entry of attributes) {
    const row = asRecord(entry);
    if (!row) continue;
    const key = cleanText(row.key ?? row.title, 120);
    const value = cleanText(row.value, 300);
    if (key && value) items.push({ key, value });
  }
  if (items.length > 0) return items;

  const groups = Array.isArray(record.attribute_groups) ? record.attribute_groups : [];
  for (const group of groups) {
    const groupRecord = asRecord(group);
    const entries =
      groupRecord && Array.isArray(groupRecord.attributes) ? groupRecord.attributes : [];
    for (const entry of entries) {
      const row = asRecord(entry);
      if (!row) continue;
      const key = cleanText(row.title ?? row.key, 120);
      const value = cleanText(row.value, 300);
      if (key && value) items.push({ key, value });
    }
  }
  return items;
}

function mapImages(record: Record<string, unknown>): string[] {
  const urls: string[] = [];
  const seen = new Set<string>();
  const main = imageFrom(record.photo);
  if (main) {
    seen.add(main);
    urls.push(main);
  }
  const photos = Array.isArray(record.photos) ? record.photos : [];
  for (const entry of photos) {
    const url = imageFrom(entry);
    if (url && !seen.has(url)) {
      seen.add(url);
      urls.push(url);
    }
    if (urls.length >= MAX_IMAGES) break;
  }
  return urls.slice(0, MAX_IMAGES);
}

function normalizeVendor(record: Record<string, unknown>): SellerRef | null {
  const vendor = asRecord(record.vendor);
  if (!vendor) return null;
  return {
    id: positiveIntegerOrNull(vendor.id),
    identifier: cleanText(vendor.identifier, 80),
    title: cleanText(vendor.title ?? vendor.name, 200),
  };
}

export async function getProduct(ref: ProductRef): Promise<ProductDetails> {
  const id = resolveProductId(ref);
  let result: JsonResult;
  try {
    result = await getJson(`/web/v1/core/product/${id}`);
  } catch (error) {
    if (error instanceof BasalamError && error.status === 404) {
      throw new BasalamError(
        `Basalam has no product with id ${id}. Check the id, or run basalam_search_products to find one.`,
        404,
      );
    }
    throw error;
  }
  const raw = asRecord(result.json);
  if (!raw) throw malformed("product");
  const numericId = positiveIntegerOrNull(raw.id);
  if (!numericId) throw malformed("product");

  const price = moneyFromRial(raw.price);
  const primary = secondaryMoney(raw.primary_price ?? raw.primaryPrice, price);
  const description = cleanLongText(raw.description, 4_000);
  const attributes = attributeItems(raw);
  const category = mapProductCategory(raw);
  const categoryPath = [category?.parent_title, category?.title].filter((part): part is string =>
    Boolean(part),
  );
  const categoryIds = [category?.parent_id, category?.id].filter(
    (part): part is number => part !== null && part !== undefined,
  );
  const reviewCount = integerOrNull(raw.review_count) ?? 0;

  return {
    id: numericId,
    title: cleanText(raw.title ?? raw.name, 300),
    description: description.text,
    description_truncated: description.truncated,
    price,
    primary_price: primary,
    discount_percent: discountPercent(price, primary),
    available: typeof raw.is_available === "boolean" ? raw.is_available : null,
    saleable: typeof raw.is_saleable === "boolean" ? raw.is_saleable : null,
    stock: integerOrNull(raw.inventory),
    rating: {
      average: reviewCount > 0 ? decimalOrNull(raw.rating) : null,
      count: reviewCount,
    },
    sales_count: integerOrNull(raw.salesCount ?? raw.sales_count),
    view_count: integerOrNull(raw.viewCount ?? raw.view_count),
    category,
    category_path: categoryPath,
    category_ids: categoryIds,
    attributes: attributes.slice(0, MAX_ATTRIBUTES),
    attributes_truncated: attributes.length > MAX_ATTRIBUTES,
    images: mapImages(raw),
    vendor: normalizeVendor(raw),
    created_at: cleanText(raw.created_at, 80),
    updated_at: cleanText(raw.updated_at, 80),
    url: siteProductUrl(numericId),
    source: SOURCE,
    source_url: result.sourceUrl,
    retrieved_at: result.retrievedAt,
  };
}

// --------------------------------------------------------------- seller

const SELLER_IDENTIFIER_PATTERN = /^[A-Za-z0-9_][A-Za-z0-9_.-]{0,79}$/;

const RESERVED_SITE_SEGMENTS = new Set([
  "p",
  "s",
  "cat",
  "category",
  "subcategory",
  "user",
  "vendor",
  "account",
  "search",
  "cart",
  "about",
  "landings",
  "explore",
  "city",
  "guides",
  "bazarche",
  "promotions",
  "editors-choice",
  "reels",
  "reel",
  "pgp",
  "dl-app",
  "discovery",
]);

export function extractSellerIdentifier(value: string): string | null {
  const text = value.trim();
  if (!text) return null;
  if (!text.includes("/") && !text.includes("?") && !text.includes(":")) {
    if (!SELLER_IDENTIFIER_PATTERN.test(text)) return null;
    return RESERVED_SITE_SEGMENTS.has(text.toLowerCase()) ? null : text;
  }
  let url: URL;
  try {
    url = new URL(text);
  } catch {
    return null;
  }
  if (url.protocol !== "https:") return null;
  const host = url.hostname.toLowerCase();
  if (host !== "basalam.com" && host !== "www.basalam.com") return null;
  const segment = url.pathname.split("/").filter(Boolean)[0];
  if (!segment) return null;
  let decoded: string;
  try {
    decoded = decodeURIComponent(segment).replace(/^@/, "");
  } catch {
    return null;
  }
  if (RESERVED_SITE_SEGMENTS.has(decoded.toLowerCase())) return null;
  return SELLER_IDENTIFIER_PATTERN.test(decoded) ? decoded : null;
}

export interface SellerRefInput {
  id?: string;
  identifier?: string;
  url?: string;
}

export interface SellerDetails {
  id: number | null;
  identifier: string | null;
  title: string | null;
  city: string | null;
  province: string | null;
  status: string | null;
  is_active: boolean | null;
  product_count: number | null;
  score: number | null;
  summary: string | null;
  logo_url: string | null;
  cover_url: string | null;
  created_at: string | null;
  last_activity: string | null;
  url: string | null;
  source: string;
  source_url: string;
  retrieved_at: string;
}

function normalizeSeller(raw: Record<string, unknown>, result: JsonResult): SellerDetails {
  const city = asRecord(raw.city);
  const province = city ? asRecord(city.province) : null;
  const status = asRecord(raw.status);
  const covers = Array.isArray(raw.covers) ? raw.covers : [];
  const identifier = cleanText(raw.identifier, 80);
  return {
    id: positiveIntegerOrNull(raw.id),
    identifier,
    title: cleanText(raw.title ?? raw.name, 200),
    city: cleanText(city?.name ?? city?.title, 100),
    province: cleanText(province?.name ?? province?.title, 100),
    status: cleanText(status?.title ?? status?.name ?? raw.status, 80),
    is_active: typeof raw.is_active === "boolean" ? raw.is_active : null,
    product_count: integerOrNull(raw.product_count ?? raw.products_count),
    score: decimalOrNull(raw.score),
    summary: cleanText(raw.summary ?? raw.description, 600),
    logo_url: imageFrom(raw.logo),
    cover_url: imageFrom(covers[0]),
    created_at: cleanText(raw.created_at, 80),
    last_activity: cleanText(raw.last_activity, 80),
    url: identifier ? siteSellerUrl(identifier) : null,
    source: SOURCE,
    source_url: result.sourceUrl,
    retrieved_at: result.retrievedAt,
  };
}

function resolveSellerRef(ref: SellerRefInput): { id: string } | { identifier: string } {
  const rawId = ref.id?.trim() ?? "";
  const rawIdentifier = ref.identifier?.trim() ?? "";
  const rawUrl = ref.url?.trim() ?? "";
  const provided = [rawId, rawIdentifier, rawUrl].filter(Boolean);
  if (provided.length === 0) {
    throw new BasalamError(
      "Pass a seller id, seller identifier, or a basalam.com seller URL. Run basalam_search_products to find the vendor identifier.",
    );
  }
  if (provided.length > 1) {
    throw new BasalamError(
      "Pass only one of id, identifier, or url so the server knows which seller you mean.",
    );
  }

  if (rawId) {
    const id = canonicalPositiveId(rawId);
    if (!id) {
      throw new BasalamError(
        "Invalid seller id. Pass the numeric vendor id returned by basalam_search_products, for example 1761655.",
      );
    }
    return { id };
  }
  if (rawIdentifier) {
    if (!SELLER_IDENTIFIER_PATTERN.test(rawIdentifier)) {
      throw new BasalamError(
        "Invalid seller identifier. Pass the vendor identifier from basalam_search_products, for example bazargani-omid.",
      );
    }
    return { identifier: rawIdentifier };
  }
  const identifier = extractSellerIdentifier(rawUrl);
  if (!identifier) {
    throw new BasalamError(
      "Invalid seller URL. Pass a basalam.com seller URL such as https://basalam.com/bazargani-omid, or the identifier itself.",
    );
  }
  return { identifier };
}

export async function getSeller(ref: SellerRefInput): Promise<SellerDetails> {
  const resolved = resolveSellerRef(ref);
  let result: JsonResult;
  let raw: Record<string, unknown>;
  if ("id" in resolved) {
    try {
      result = await getJson(`/web/v1/core/vendors/${resolved.id}`);
    } catch (error) {
      if (error instanceof BasalamError && error.status === 404) {
        throw new BasalamError(
          `Basalam has no seller with id ${resolved.id}. Check the id, or run basalam_search_products to find a vendor id.`,
          404,
        );
      }
      throw error;
    }
    const record = asRecord(result.json);
    if (!record) throw malformed("seller");
    raw = record;
  } else {
    result = await getJson("/web/v1/echo-core/vendors", { identifiers: resolved.identifier });
    const record = asRecord(result.json);
    const list = record && Array.isArray(record.data) ? record.data : null;
    if (!list) throw malformed("seller");
    const first = list.length > 0 ? asRecord(list[0]) : null;
    if (!first) {
      throw new BasalamError(
        `Basalam has no seller with identifier «${resolved.identifier}». Check the spelling, or open the seller page on basalam.com.`,
        404,
      );
    }
    raw = first;
  }

  return normalizeSeller(raw, result);
}

// --------------------------------------------------------------- categories

export interface CategoryNode {
  id: number;
  title: string | null;
  slug: string | null;
  level: number | null;
  parent_id: number | null;
  children_count: number;
  image_url: string | null;
  children?: CategoryNode[];
}

export interface CategoriesResult {
  depth: number;
  parent: { id: number; title: string | null } | null;
  categories: CategoryNode[];
  returned_count: number;
  truncated: boolean;
  note?: string;
  source: string;
  source_url: string;
  retrieved_at: string;
}

interface CategoryState {
  count: number;
  truncated: boolean;
}

function categoryChildren(value: unknown): unknown[] {
  const record = asRecord(value);
  return record && Array.isArray(record.children) ? record.children : [];
}

function findCategory(nodes: unknown[], id: number, depth = 0): Record<string, unknown> | null {
  if (depth > MAX_CATEGORY_SEARCH_DEPTH) return null;
  for (const node of nodes) {
    const record = asRecord(node);
    if (!record) continue;
    if (integerOrNull(record.id) === id) return record;
    const found = findCategory(categoryChildren(record), id, depth + 1);
    if (found) return found;
  }
  return null;
}

function projectCategory(
  value: unknown,
  remainingDepth: number,
  state: CategoryState,
): CategoryNode | null {
  const record = asRecord(value);
  if (!record) return null;
  const id = positiveIntegerOrNull(record.id);
  if (!id) return null;
  state.count += 1;
  const rawChildren = categoryChildren(record);
  const node: CategoryNode = {
    id,
    title: cleanText(record.title, 150),
    slug: cleanText(record.slug, 150),
    level: integerOrNull(record.level),
    parent_id: integerOrNull(record.parent_id),
    children_count: rawChildren.length,
    image_url: imageFrom(record.image_url),
  };
  if (remainingDepth > 1 && rawChildren.length > 0) {
    const children: CategoryNode[] = [];
    for (const child of rawChildren) {
      if (state.count >= MAX_CATEGORY_NODES) {
        state.truncated = true;
        break;
      }
      const projected = projectCategory(child, remainingDepth - 1, state);
      if (projected) children.push(projected);
    }
    if (children.length > 0) node.children = children;
  }
  return node;
}

export async function listCategories(parentId?: number, depth = 1): Promise<CategoriesResult> {
  const safeDepth = Number.isInteger(depth) ? Math.max(1, Math.min(depth, 3)) : 1;
  const result = await getJson("/web/v1/navigation/navigation/tree");
  const raw = asRecord(result.json);
  const tree = raw && Array.isArray(raw.data) ? raw.data : null;
  if (!tree) throw malformed("categories");

  let sourceNodes = tree;
  let parent: CategoriesResult["parent"] = null;
  if (parentId !== undefined && parentId !== 0) {
    const found = findCategory(tree, parentId);
    if (!found) {
      throw new BasalamError(
        `Basalam has no category with id ${parentId}. Call basalam_list_categories with no parent_id to see top-level category ids.`,
        404,
      );
    }
    sourceNodes = categoryChildren(found);
    parent = {
      id: parentId,
      title: cleanText(found.title, 150),
    };
  }

  const state: CategoryState = { count: 0, truncated: false };
  const categories: CategoryNode[] = [];
  for (const node of sourceNodes) {
    if (state.count >= MAX_CATEGORY_NODES) {
      state.truncated = true;
      break;
    }
    const projected = projectCategory(node, safeDepth, state);
    if (projected) categories.push(projected);
  }

  const notes: string[] = [];
  if (categories.length === 0) {
    notes.push("Basalam returned no categories for this request. Try without parent_id.");
  }
  if (state.truncated) {
    notes.push(
      `The category list was truncated at ${MAX_CATEGORY_NODES} nodes. Use a smaller depth or a parent_id.`,
    );
  }

  return {
    depth: safeDepth,
    parent,
    categories,
    returned_count: state.count,
    truncated: state.truncated,
    ...(notes.length > 0 ? { note: notes.join(" ") } : {}),
    source: SOURCE,
    source_url: result.sourceUrl,
    retrieved_at: result.retrievedAt,
  };
}
