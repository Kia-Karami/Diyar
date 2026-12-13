const API_ORIGIN = "https://api.digikala.com";
const SITE_ORIGIN = "https://www.digikala.com";
const USER_AGENT = "diyar-mcp/digikala (+https://github.com/Kia-Karami/Diyar)";
const REQUEST_TIMEOUT_MS = 15_000;
const MAX_RETRIES = 2;
const RETRY_BASE_DELAY_MS = 400;
const MAX_RETRY_DELAY_MS = 5_000;

export const CACHE_TTL_MS = 60_000;

export const SEARCH_ENDPOINT = `${API_ORIGIN}/discovery/api/v1/search`;
export const SUGGESTIONS_ENDPOINT = `${API_ORIGIN}/discovery/api/v2/autocomplete`;

export function productEndpoint(id: number): string {
  return `${API_ORIGIN}/product/v1/products/${id}/`;
}

export type SortKey = "relevance" | "price_asc" | "price_desc" | "newest";

const SORT_IDS: Record<SortKey, number> = {
  relevance: 22,
  price_asc: 20,
  price_desc: 21,
  newest: 1,
};

const SORT_LABELS: Record<SortKey, string> = {
  relevance: "relevance",
  price_asc: "price ascending",
  price_desc: "price descending",
  newest: "newest",
};

export type Availability = "in_stock" | "out_of_stock" | "unknown";

export type DigikalaErrorCode =
  | "invalid_input"
  | "not_found"
  | "rate_limited"
  | "server_error"
  | "forbidden"
  | "http_error"
  | "invalid_response"
  | "network_error";

export class DigikalaError extends Error {
  readonly code: DigikalaErrorCode;
  readonly status: number | undefined;

  constructor(code: DigikalaErrorCode, message: string, status?: number) {
    super(message);
    this.name = "DigikalaError";
    this.code = code;
    this.status = status;
  }
}

export interface PriceInfo {
  /** Current selling price in Toman. Digikala's API reports Rial, so this is Rial / 10. */
  toman: number;
  /** Persian-digit Toman string, e.g. "۶۲٬۰۶۴٬۴۰۰ تومان". */
  formatted: string;
  /** Raw API value. Digikala reports prices in Rial. */
  rial: number;
  /** The raw API value formatted with thousands separators, e.g. "620,644,000 ریال". */
  raw_formatted: string;
  previous_toman: number | null;
  previous_formatted: string | null;
  discount_percent: number | null;
  is_promotion: boolean;
}

export interface RatingInfo {
  score: number;
  out_of: 5;
  percent: number;
  count: number;
}

export interface ProductSummary {
  id: number;
  title: string;
  title_en: string | null;
  price: PriceInfo | null;
  rating: RatingInfo | null;
  availability: Availability;
  available: boolean;
  url: string | null;
  image_url: string | null;
}

export interface SearchResult {
  query: string;
  page: number;
  sort: SortKey;
  sort_label: string;
  total_pages: number;
  total_items: number;
  products: ProductSummary[];
  source: string;
  retrieved_at: string;
}

export interface Spec {
  title: string;
  value: string;
}

export interface SpecGroup {
  title: string;
  attributes: Spec[];
}

export interface ProductDetails {
  id: number;
  title: string;
  title_en: string | null;
  brand: string | null;
  brand_en: string | null;
  category: string | null;
  url: string | null;
  image_url: string | null;
  status: string | null;
  availability: Availability;
  available: boolean;
  price: PriceInfo | null;
  rating: RatingInfo | null;
  key_specs: Spec[];
  specifications: SpecGroup[];
  source: string;
  retrieved_at: string;
}

export interface PriceResult {
  id: number;
  title: string;
  url: string | null;
  status: string | null;
  availability: Availability;
  available: boolean;
  price: PriceInfo | null;
  source: string;
  retrieved_at: string;
}

/** The minimum a cart action needs from the public product endpoint. */
export interface ProductPurchaseInfo {
  id: number;
  title: string;
  status: string | null;
  availability: Availability;
  available: boolean;
  /** Digikala's default product variant id, the value cart endpoints accept. */
  variant_id: number | null;
  price: PriceInfo | null;
  url: string | null;
}

export interface Suggestion {
  text: string;
  type: string | null;
  category: string | null;
  url: string | null;
}

export interface SuggestionsResult {
  query: string;
  suggestions: Suggestion[];
  source: string;
  retrieved_at: string;
}

interface CachedResponse {
  body: unknown;
  retrievedAt: string;
  expiresAt: number;
}

const cache = new Map<string, CachedResponse>();

export function clearCache(): void {
  cache.clear();
}

function record(value: unknown): Record<string, unknown> | null {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function get(value: unknown, ...keys: string[]): unknown {
  let current: unknown = value;
  for (const key of keys) {
    const item = record(current);
    if (item === null) return undefined;
    current = item[key];
  }
  return current;
}

function array(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function text(value: unknown): string | null {
  return typeof value === "string" && value.trim() !== "" ? value : null;
}

function number(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function boolean(value: unknown): boolean {
  return value === true;
}

function invalidShape(detail: string): DigikalaError {
  return new DigikalaError(
    "invalid_response",
    `Digikala returned an unexpected response (missing ${detail}). The public API may have changed; try again later.`,
  );
}

const PERSIAN_DIGITS = ["۰", "۱", "۲", "۳", "۴", "۵", "۶", "۷", "۸", "۹"];

function grouped(value: number): string {
  return Math.round(value)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}

function persianDigits(value: string): string {
  return value.replace(/\d/g, (digit) => PERSIAN_DIGITS[Number(digit)] ?? digit);
}

function tomanString(toman: number): string {
  return `${persianDigits(grouped(toman)).replace(/,/g, "٬")} تومان`;
}

/** Formats a Toman amount the same way every price in this server is formatted. */
export function formatToman(toman: number): string {
  return tomanString(toman);
}

function rialString(rial: number): string {
  return `${grouped(rial)} ریال`;
}

function buildPrice(value: unknown): PriceInfo | null {
  const price = record(value);
  if (price === null) return null;

  const sellingRial = number(price.selling_price);
  if (sellingRial === null || sellingRial <= 0) return null;

  const rrpRial = number(price.rrp_price);
  const hasPrevious = rrpRial !== null && rrpRial > sellingRial;
  const toman = Math.round(sellingRial / 10);
  const previousToman = hasPrevious ? Math.round(rrpRial / 10) : null;

  const apiDiscount = number(price.discount_percent);
  const discountPercent =
    apiDiscount !== null
      ? Math.round(apiDiscount * 100) / 100
      : hasPrevious
        ? Math.round(((rrpRial - sellingRial) / rrpRial) * 10_000) / 100
        : null;

  return {
    toman,
    formatted: tomanString(toman),
    rial: sellingRial,
    raw_formatted: rialString(sellingRial),
    previous_toman: previousToman,
    previous_formatted: previousToman === null ? null : tomanString(previousToman),
    discount_percent: discountPercent,
    is_promotion: boolean(price.is_promotion),
  };
}

function priceFromProduct(product: Record<string, unknown>): PriceInfo | null {
  const firstVariant = array(product.variants)[0];
  return (
    buildPrice(product.price) ??
    buildPrice(get(product, "default_variant", "price")) ??
    buildPrice(get(firstVariant, "price"))
  );
}

function buildRating(value: unknown): RatingInfo | null {
  const rating = record(value);
  if (rating === null) return null;

  const rate = number(rating.rate);
  const count = number(rating.count);
  if (rate === null || count === null || count <= 0) return null;

  const percent = Math.round(rate * 100) / 100;
  return {
    score: Math.round((rate / 20) * 10) / 10,
    out_of: 5,
    percent,
    count,
  };
}

function buildAvailability(
  status: unknown,
  variantStatus: unknown,
): { availability: Availability; available: boolean } {
  const value = text(variantStatus) ?? text(status);
  if (value === "marketable" || value === "in_stock" || value === "available") {
    return { availability: "in_stock", available: true };
  }
  if (
    value === "out_of_stock" ||
    value === "unavailable" ||
    value === "stop_production" ||
    value === "inactive"
  ) {
    return { availability: "out_of_stock", available: false };
  }
  return { availability: "unknown", available: false };
}

function siteUrl(value: unknown): string | null {
  const raw = text(value);
  if (raw === null) return null;
  if (/^https?:\/\//i.test(raw)) return raw;
  return `${SITE_ORIGIN}${raw.startsWith("/") ? "" : "/"}${raw}`;
}

function mainImage(value: unknown): string | null {
  const urls = get(value, "images", "main", "url");
  return siteUrl(array(urls)[0]);
}

function productUrl(product: Record<string, unknown>): string | null {
  return siteUrl(get(product, "meta", "share_url")) ?? siteUrl(get(product, "url", "uri"));
}

function mapSpecAttributes(value: unknown): Spec[] {
  const specs: Spec[] = [];
  for (const item of array(value)) {
    const attribute = record(item);
    if (attribute === null) continue;

    const title = text(attribute.title);
    if (title === null) continue;

    const values = array(attribute.values)
      .map((entry) => text(entry))
      .filter((entry): entry is string => entry !== null);
    if (values.length === 0) continue;

    specs.push({ title, value: values.join("، ") });
  }
  return specs;
}

function mapSpecGroups(value: unknown): SpecGroup[] {
  const groups: SpecGroup[] = [];
  for (const item of array(value)) {
    const group = record(item);
    if (group === null) continue;

    const title = text(group.title);
    if (title === null) continue;

    const attributes = mapSpecAttributes(group.attributes);
    if (attributes.length === 0) continue;

    groups.push({ title, attributes });
  }
  return groups;
}

function summaryFromProduct(value: unknown): ProductSummary | null {
  const product = record(value);
  if (product === null) return null;

  const id = number(product.id);
  if (id === null) return null;

  const availability = buildAvailability(product.status, get(product, "default_variant", "status"));

  return {
    id,
    title: text(product.title_fa) ?? text(product.title_en) ?? `Product ${id}`,
    title_en: text(product.title_en),
    price: priceFromProduct(product),
    rating: buildRating(product.rating),
    availability: availability.availability,
    available: availability.available,
    url: siteUrl(get(product, "url", "uri")),
    image_url: mainImage(product),
  };
}

function detailsFromProduct(
  product: Record<string, unknown>,
  source: string,
  retrievedAt: string,
): ProductDetails {
  const id = number(product.id);
  if (id === null) throw invalidShape("product.id");

  const availability = buildAvailability(product.status, get(product, "default_variant", "status"));
  const brand = record(product.brand);
  const category = record(product.category);
  const keySpecs = mapSpecAttributes(get(product, "review", "attributes")).slice(0, 8);

  return {
    id,
    title: text(product.title_fa) ?? text(product.title_en) ?? `Product ${id}`,
    title_en: text(product.title_en),
    brand: text(brand?.title_fa) ?? text(brand?.title_en),
    brand_en: text(brand?.title_en),
    category: text(category?.title_fa) ?? text(category?.title_en),
    url: productUrl(product),
    image_url: mainImage(product),
    status: text(product.status),
    availability: availability.availability,
    available: availability.available,
    price: priceFromProduct(product),
    rating: buildRating(product.rating),
    key_specs: keySpecs,
    specifications: mapSpecGroups(product.specifications),
    source,
    retrieved_at: retrievedAt,
  };
}

function statusError(status: number): DigikalaError {
  if (status === 404) {
    return new DigikalaError(
      "not_found",
      "Digikala returned 404 (not found). Check the numeric product id or the digikala.com product URL, then try again.",
      404,
    );
  }
  if (status === 429) {
    return new DigikalaError(
      "rate_limited",
      "Digikala is rate-limiting this client (HTTP 429). Wait about a minute, then try again.",
      429,
    );
  }
  if (status === 403) {
    return new DigikalaError(
      "forbidden",
      "Digikala blocked this request (HTTP 403). The public API may be blocking automated traffic; wait a moment and retry, or open the product in a browser.",
      403,
    );
  }
  if (status >= 500) {
    return new DigikalaError(
      "server_error",
      `Digikala's API returned a server error (HTTP ${status}) after retries. Try again in a minute.`,
      status,
    );
  }
  return new DigikalaError(
    "http_error",
    `Digikala returned HTTP ${status}. Try again; if it persists, the public API may have changed.`,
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
    Accept: "application/json",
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
      throw new DigikalaError(
        "network_error",
        "Could not reach Digikala. Check the network connection, then try again.",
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

  throw new DigikalaError(
    "server_error",
    "Digikala did not return a usable response after retries. Try again in a minute.",
  );
}

function remember(url: string, body: unknown, retrievedAt: string): void {
  if (cache.size >= 100) {
    const oldest = cache.keys().next().value;
    if (typeof oldest === "string") cache.delete(oldest);
  }
  cache.set(url, {
    body,
    retrievedAt,
    expiresAt: Date.now() + CACHE_TTL_MS,
  });
}

async function requestJson(url: string): Promise<{ body: unknown; retrievedAt: string }> {
  const cached = cache.get(url);
  if (cached !== undefined && cached.expiresAt > Date.now()) {
    return { body: cached.body, retrievedAt: cached.retrievedAt };
  }

  const response = await fetchWithRetry(url);
  if (!response.ok) throw statusError(response.status);

  const raw = await response.text();
  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    throw new DigikalaError(
      "invalid_response",
      `Digikala returned a non-JSON response (HTTP ${response.status}). The public API may have changed; try again later.`,
      response.status,
    );
  }

  const retrievedAt = new Date().toISOString();
  remember(url, body, retrievedAt);
  return { body, retrievedAt };
}

function dataObject(body: unknown): Record<string, unknown> {
  const data = get(body, "data");
  const value = record(data);
  if (value === null) throw invalidShape("data object");
  return value;
}

export function parseProductId(input: string): number {
  const value = input.trim();
  if (value === "") {
    throw new DigikalaError(
      "invalid_input",
      "Pass a numeric Digikala product id or a full https://www.digikala.com/product/dkp-<id>/... URL.",
    );
  }

  if (/^\d+$/.test(value)) {
    const id = Number(value);
    if (Number.isSafeInteger(id) && id > 0) return id;
  }

  if (/^https?:\/\//i.test(value)) {
    let parsed: URL;
    try {
      parsed = new URL(value);
    } catch {
      throw new DigikalaError(
        "invalid_input",
        "That URL could not be parsed. Pass a full https://www.digikala.com/product/dkp-<id>/... URL.",
      );
    }

    const host = parsed.hostname.toLowerCase();
    if (host !== "digikala.com" && !host.endsWith(".digikala.com")) {
      throw new DigikalaError(
        "invalid_input",
        "Only digikala.com product URLs are supported. Pass a numeric product id or a full https://www.digikala.com/product/dkp-<id>/... URL.",
      );
    }

    const match = parsed.pathname.match(/\/product\/(?:dkp-)?(\d+)(?:\/|$)/i);
    if (match?.[1] !== undefined) {
      const id = Number(match[1]);
      if (Number.isSafeInteger(id) && id > 0) return id;
    }

    throw new DigikalaError(
      "invalid_input",
      "No product id was found in that URL. Use a URL like https://www.digikala.com/product/dkp-17986495/... or pass the numeric id.",
    );
  }

  throw new DigikalaError(
    "invalid_input",
    "Pass a numeric Digikala product id or a full https://www.digikala.com/product/dkp-<id>/... URL.",
  );
}

export async function searchProducts(options: {
  query: string;
  page?: number | undefined;
  sort?: SortKey | undefined;
}): Promise<SearchResult> {
  const query = options.query.trim();
  if (query === "") {
    throw new DigikalaError(
      "invalid_input",
      "Search query is empty. Pass a product name in Persian or English, e.g. «گوشی سامسونگ».",
    );
  }

  const page = options.page ?? 1;
  if (!Number.isInteger(page) || page < 1 || page > 50) {
    throw new DigikalaError(
      "invalid_input",
      "Page must be an integer from 1 to 50. Digikala returns 20 products per page.",
    );
  }

  const sort = options.sort ?? "relevance";
  const params = new URLSearchParams({
    q: query,
    page: String(page),
    sort: String(SORT_IDS[sort]),
  });
  const { body, retrievedAt } = await requestJson(`${SEARCH_ENDPOINT}?${params.toString()}`);
  const data = dataObject(body);

  if (!Array.isArray(data.products)) {
    throw invalidShape("data.products[]");
  }

  const products = data.products
    .map(summaryFromProduct)
    .filter((product): product is ProductSummary => product !== null);

  return {
    query,
    page,
    sort,
    sort_label: SORT_LABELS[sort],
    total_pages: number(get(data, "pager", "total_pages")) ?? 0,
    total_items: number(get(data, "pager", "total_items")) ?? 0,
    products,
    source: SEARCH_ENDPOINT,
    retrieved_at: retrievedAt,
  };
}

export async function getProduct(input: string): Promise<ProductDetails> {
  const id = parseProductId(input);
  const source = productEndpoint(id);
  const { body, retrievedAt } = await requestJson(source);
  const data = dataObject(body);
  const product = record(data.product);
  if (product === null) throw invalidShape("data.product");

  return detailsFromProduct(product, source, retrievedAt);
}

export async function getPrice(input: string): Promise<PriceResult> {
  const product = await getProduct(input);
  return {
    id: product.id,
    title: product.title,
    url: product.url,
    status: product.status,
    availability: product.availability,
    available: product.available,
    price: product.price,
    source: product.source,
    retrieved_at: product.retrieved_at,
  };
}

/**
 * Reads the default variant id for a product. Cart endpoints on Digikala's web
 * app take variant ids, not product ids. Public endpoint; no login needed.
 */
export async function getProductPurchaseInfo(input: string): Promise<ProductPurchaseInfo> {
  const id = parseProductId(input);
  const source = productEndpoint(id);
  const { body } = await requestJson(source);
  const data = dataObject(body);
  const product = record(data.product);
  if (product === null) throw invalidShape("data.product");

  const defaultVariant = record(product.default_variant);
  const firstVariant = record(array(product.variants)[0]);
  const variant = defaultVariant ?? firstVariant;
  const availability = buildAvailability(product.status, get(variant, "status"));

  return {
    id,
    title: text(product.title_fa) ?? text(product.title_en) ?? `Product ${id}`,
    status: text(product.status),
    availability: availability.availability,
    available: availability.available,
    variant_id: number(variant?.id),
    price: buildPrice(get(variant, "price")) ?? priceFromProduct(product),
    url: productUrl(product),
  };
}

export async function getSuggestions(queryInput: string): Promise<SuggestionsResult> {
  const query = queryInput.trim();
  if (query === "") {
    throw new DigikalaError(
      "invalid_input",
      "Suggestion query is empty. Pass a search phrase in Persian or English, e.g. «گوشی».",
    );
  }

  const params = new URLSearchParams({ q: query });
  const { body, retrievedAt } = await requestJson(`${SUGGESTIONS_ENDPOINT}?${params.toString()}`);
  const data = dataObject(body);

  if (!Array.isArray(data.auto_complete)) {
    throw invalidShape("data.auto_complete[]");
  }

  const suggestions: Suggestion[] = [];
  for (const item of data.auto_complete.slice(0, 10)) {
    const entry = record(item);
    if (entry === null) continue;

    const title = text(entry.title);
    if (title === null) continue;

    suggestions.push({
      text: title,
      type: text(entry.type),
      category: text(entry.category_title),
      url: siteUrl(get(entry, "url", "url")),
    });
  }

  return {
    query,
    suggestions,
    source: SUGGESTIONS_ENDPOINT,
    retrieved_at: retrievedAt,
  };
}
