import { CATEGORIES, CITIES, normalizeCategory, resolveCity, type City } from "./constants.js";

const API_BASE = "https://www.sheypoor.com/api/v10.0.0";
const SITE_BASE = "https://www.sheypoor.com";
const USER_AGENT = "diyar-mcp/sheypoor (+https://github.com/Kia-Karami/Diyar)";
const CACHE_TTL_MS = 60_000;
const MAX_RETRIES = 2;
const RETRY_BASE_MS = 400;
const MAX_PAGE = 20;
const SOURCE = "sheypoor.com (public web API /api/v10.0.0)";

export class SheypoorError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SheypoorError";
  }
}

type JsonObject = Record<string, unknown>;

interface CacheEntry {
  expiresAt: number;
  data: unknown;
}

const cache = new Map<string, CacheEntry>();

/** Exposed for tests; not part of the tool surface. */
export function clearCache(): void {
  cache.clear();
}

function cacheGet(key: string): unknown {
  const entry = cache.get(key);
  if (entry === undefined) {
    return undefined;
  }
  if (Date.now() >= entry.expiresAt) {
    cache.delete(key);
    return undefined;
  }
  return entry.data;
}

function cacheSet(key: string, data: unknown): void {
  if (cache.size >= 100) {
    const oldest = cache.keys().next().value;
    if (oldest !== undefined) {
      cache.delete(oldest);
    }
  }
  cache.set(key, { expiresAt: Date.now() + CACHE_TTL_MS, data });
}

function asObject(value: unknown): JsonObject | undefined {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as JsonObject)
    : undefined;
}

function asArray(value: unknown): unknown[] | undefined {
  return Array.isArray(value) ? value : undefined;
}

function asString(value: unknown): string | undefined {
  return typeof value === "string" ? value : undefined;
}

function asNumber(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function retryDelay(response: Response, attempt: number): number {
  const retryAfter = Number(response.headers.get("retry-after"));
  if (Number.isFinite(retryAfter) && retryAfter > 0) {
    return Math.min(retryAfter * 1000, 5000);
  }
  return RETRY_BASE_MS * 2 ** attempt;
}

async function readApiMessage(response: Response): Promise<string | undefined> {
  try {
    const text = await response.text();
    try {
      const parsed = asObject(JSON.parse(text) as unknown);
      const firstError = asObject(asArray(parsed?.errors)?.[0]);
      const message =
        asString(firstError?.title) ??
        asString(parsed?.detail) ??
        asString(parsed?.message) ??
        asString(firstError?.detail);
      if (message !== undefined && message.length > 0) {
        return message.slice(0, 200);
      }
    } catch {
      // Not JSON; fall through to the short text form.
    }
    const compact = text.replace(/\s+/g, " ").trim();
    return compact.length > 0 ? compact.slice(0, 200) : undefined;
  } catch {
    return undefined;
  }
}

interface FetchOptions {
  notFoundMessage?: string;
}

async function fetchJson(url: string, options: FetchOptions = {}): Promise<unknown> {
  const cached = cacheGet(url);
  if (cached !== undefined) {
    return cached;
  }

  for (let attempt = 0; attempt <= MAX_RETRIES; attempt += 1) {
    let response: Response;
    try {
      const headers = new Headers();
      headers.set("Accept", "application/json");
      headers.set("User-Agent", USER_AGENT);
      response = await fetch(url, {
        method: "GET",
        headers,
        signal: AbortSignal.timeout(15_000),
      });
    } catch (error: unknown) {
      const timedOut = error instanceof Error && error.name === "TimeoutError";
      throw new SheypoorError(
        timedOut
          ? "Sheypoor did not respond within 15 seconds. Check your connection and try again."
          : "Could not reach Sheypoor. Check your internet connection and try again.",
      );
    }

    if (response.status === 429 || response.status >= 500) {
      if (attempt < MAX_RETRIES) {
        await sleep(retryDelay(response, attempt));
        continue;
      }
      const what =
        response.status === 429
          ? "Sheypoor is rate-limiting requests (HTTP 429) after 3 attempts. Wait a minute and try again."
          : `Sheypoor returned a server error (HTTP ${response.status}) after 3 attempts. Try again later.`;
      throw new SheypoorError(what);
    }

    if (response.status === 404 && options.notFoundMessage !== undefined) {
      throw new SheypoorError(options.notFoundMessage);
    }

    if (!response.ok) {
      const apiMessage = await readApiMessage(response);
      const detail = apiMessage === undefined ? "" : `: ${apiMessage}`;
      throw new SheypoorError(
        `Sheypoor returned HTTP ${response.status}${detail}. Check the city, category and listing token, then try again.`,
      );
    }

    let text: string;
    try {
      text = await response.text();
    } catch {
      throw new SheypoorError("The Sheypoor response was cut off while reading it. Try again.");
    }

    let data: unknown;
    try {
      data = JSON.parse(text);
    } catch {
      throw new SheypoorError(
        "Sheypoor returned a malformed response (invalid JSON). Try again; if it keeps happening, the public endpoint may have changed.",
      );
    }

    cacheSet(url, data);
    return data;
  }

  throw new SheypoorError("Sheypoor request failed after retries. Try again later.");
}

// ---------------------------------------------------------------------------
// Prices and text safety
// ---------------------------------------------------------------------------

const DIGIT_MAP: Record<string, string> = {
  "۰": "0",
  "۱": "1",
  "۲": "2",
  "۳": "3",
  "۴": "4",
  "۵": "5",
  "۶": "6",
  "۷": "7",
  "۸": "8",
  "۹": "9",
  "٠": "0",
  "١": "1",
  "٢": "2",
  "٣": "3",
  "٤": "4",
  "٥": "5",
  "٦": "6",
  "٧": "7",
  "٨": "8",
  "٩": "9",
};

function toLatinDigits(text: string): string {
  return text.replace(/[۰-۹٠-٩]/g, (digit) => DIGIT_MAP[digit] ?? digit);
}

export interface PriceEntry {
  /** Persian label such as "رهن" (deposit), "اجاره" (rent), "قیمت", or null. */
  label: string | null;
  /** Original amount string, for example "12,500,000,000". */
  amount_text: string | null;
  /** Parsed amount in Toman, or null when the value is "توافقی" (negotiable). */
  amount_toman: number | null;
  /** Currency label, normally "تومان". */
  currency: string | null;
}

/**
 * Parse a Sheypoor amount (number or Persian/Latin string) into Toman.
 * Returns null for labels such as "توافقی" (negotiable) that have no number.
 */
export function parseToman(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) {
    return value;
  }
  if (typeof value !== "string") {
    return null;
  }
  const normalized = toLatinDigits(value)
    .replace(/[,،٬\s‌‎‏]/g, "")
    .replace(/[^\d.]/g, "");
  if (!/\d/.test(normalized)) {
    return null;
  }
  const amount = Number(normalized);
  return Number.isFinite(amount) ? amount : null;
}

const CONTACT_REMOVED = "[contact removed]";
const ADDRESS_REMOVED = "[address removed]";

export function stripHtml(text: string): string {
  return text
    .replace(/<\s*br\s*\/?\s*>/gi, "\n")
    .replace(/<\s*\/\s*(?:p|div|li|tr|h[1-6])\s*>/gi, "\n")
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#0*39;/g, "'")
    .replace(/&#x27;/gi, "'")
    .replace(/[ \t]{2,}/g, " ");
}

/**
 * Remove the contact details Sheypoor sellers put in free text: phone numbers
 * (including Sheypoor's masked `0939XXX0218` form), e-mail, links, social
 * handles, and lines that are clearly a postal address. This is a heuristic,
 * not a guarantee.
 */
export function sanitizeText(text: string): string {
  const digits = "0-9۰-۹٠-٩";
  const zero = "[0۰]";
  const nine = "[9۹]";
  const eight = "[8۸]";
  const sep = "[\\s\\-().]";
  let out = text;

  // Masked phone numbers such as 0939XXX0218 or ۰۹۱۲XXX۶۷۸۹.
  out = out.replace(
    new RegExp(`${zero}?${nine}[${digits}]{2}[Xx*]{2,}[${digits}]{2,}`, "g"),
    CONTACT_REMOVED,
  );
  // Mobile numbers, with optional country code and separators.
  out = out.replace(
    new RegExp(
      `(?:\\+?${nine}${eight}|00${nine}${eight}|${zero})?${nine}[${digits}]{2}${sep}*[${digits}]{3}${sep}*[${digits}]{4}`,
      "g",
    ),
    CONTACT_REMOVED,
  );
  // Landline numbers.
  out = out.replace(
    new RegExp(
      `(?:\\+?${nine}${eight}|00${nine}${eight}|${zero})[${digits}]{2,3}${sep}*[${digits}]{3,4}${sep}*[${digits}]{4}`,
      "g",
    ),
    CONTACT_REMOVED,
  );

  // "نمایش کامل" is Sheypoor's phone-reveal label.
  out = out.replace(/\(?\s*نمایش\s*کامل\s*\)?/g, "");
  // Any remaining mask that still contains X or *.
  out = out.replace(new RegExp(`[${digits}Xx*]{8,}`, "g"), (match) =>
    /[Xx*]/.test(match) ? CONTACT_REMOVED : match,
  );

  out = out.replace(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, CONTACT_REMOVED);
  out = out.replace(/(?:https?:\/\/|www\.)\S+/gi, CONTACT_REMOVED);
  out = out.replace(
    /(?:t\.me|telegram\.me|wa\.me|whatsapp\.com|instagram\.com|rubika\.ir|ble\.ir|sapp\.ir)\/\S+/gi,
    CONTACT_REMOVED,
  );
  out = out.replace(/(^|\s)@[A-Za-z0-9_.]{3,}/g, `$1${CONTACT_REMOVED}`);

  out = out
    .split("\n")
    .map((line) => {
      if (/(آدرس|نشانی)\s*[:：]/.test(line)) {
        return ADDRESS_REMOVED;
      }
      const hasAddressWord = /(پلاک|خیابان|کوچه|بلوار|میدان|بزرگراه|اتوبان|نرسیده|جنب)/.test(line);
      if (hasAddressWord && /\d/.test(toLatinDigits(line))) {
        return ADDRESS_REMOVED;
      }
      return line;
    })
    .join("\n");

  return out.replace(/\n{3,}/g, "\n\n").trim();
}

// ---------------------------------------------------------------------------
// Search
// ---------------------------------------------------------------------------

export interface SearchInput {
  query: string;
  city: string;
  category?: string;
  min_price?: number;
  max_price?: number;
  page?: number;
}

export interface ListingSummary {
  token: string;
  title: string;
  url: string;
  price: PriceEntry | null;
  prices: PriceEntry[];
  city: string | null;
  neighborhood: string | null;
  posted_time: string | null;
  image_count: number | null;
  category_id: number | null;
}

export interface SearchResult {
  source: string;
  retrieved_at: string;
  page: number;
  has_more: boolean;
  count: number;
  total: number | null;
  listings: ListingSummary[];
  request: {
    query: string;
    city: string;
    city_slug: string;
    category: string | null;
    min_price_toman: number | null;
    max_price_toman: number | null;
  };
}

function parsePrices(value: unknown): PriceEntry[] {
  const array = asArray(value);
  if (array === undefined) {
    return [];
  }
  const entries: PriceEntry[] = [];
  for (const item of array) {
    const object = asObject(item);
    if (object === undefined) {
      continue;
    }
    const label = asString(object.label)?.trim();
    const amountText =
      typeof object.amount === "number" ? String(object.amount) : asString(object.amount)?.trim();
    const currency = asString(object.currency)?.trim();
    entries.push({
      label: label !== undefined && label.length > 0 ? label : null,
      amount_text: amountText !== undefined && amountText.length > 0 ? amountText : null,
      amount_toman: parseToman(object.amount),
      currency: currency !== undefined && currency.length > 0 ? currency : null,
    });
  }
  return entries;
}

function isPriceAttribute(name: string): boolean {
  const key = name.trim();
  return (
    key === "قیمت" ||
    key === "قیمت کل" ||
    key === "قیمت فروش" ||
    key.includes("رهن") ||
    key.includes("اجاره")
  );
}

function pricesFromAttributes(value: unknown): PriceEntry[] {
  const array = asArray(value);
  if (array === undefined) {
    return [];
  }
  const entries: PriceEntry[] = [];
  for (const item of array) {
    const object = asObject(item);
    const key = asString(object?.key)?.trim();
    const rawValue = asString(object?.value)?.trim();
    if (key === undefined || rawValue === undefined || !isPriceAttribute(key)) {
      continue;
    }
    const amount = parseToman(rawValue);
    entries.push({
      label: key,
      amount_text: rawValue,
      amount_toman: amount,
      currency: amount === null ? null : "تومان",
    });
  }
  return entries;
}

function primaryPrice(prices: PriceEntry[]): PriceEntry | null {
  return prices.find((entry) => entry.amount_toman !== null) ?? prices[0] ?? null;
}

function parseLocation(value: string | undefined): {
  city: string | null;
  neighborhood: string | null;
} {
  if (value === undefined) {
    return { city: null, neighborhood: null };
  }
  const parts = value
    .split(/[،,]/)
    .map((part) => part.trim())
    .filter((part) => part.length > 0);
  const rawCity = parts[0];
  if (rawCity === undefined || rawCity === "سراسر ایران") {
    return { city: null, neighborhood: null };
  }
  const neighborhood = parts.slice(1).join("، ");
  return {
    city: rawCity,
    neighborhood: neighborhood.length > 0 ? neighborhood : null,
  };
}

function normalizeListingUrl(value: string | undefined, token: string): string {
  if (value !== undefined) {
    try {
      const url = new URL(value, SITE_BASE);
      if (/(^|\.)sheypoor\.com$/i.test(url.hostname)) {
        url.protocol = "https:";
        url.hostname = "www.sheypoor.com";
        url.search = "";
        url.hash = "";
        return url.toString();
      }
    } catch {
      // Fall through to the canonical form.
    }
  }
  return `${SITE_BASE}/v/${token}.html`;
}

/** Collect listing-shaped objects from the nested search response. */
function collectListingItems(value: unknown, out: JsonObject[]): void {
  if (Array.isArray(value)) {
    for (const item of value) {
      collectListingItems(item, out);
    }
    return;
  }
  const object = asObject(value);
  if (object === undefined) {
    return;
  }
  const attributes = asObject(object.attributes);
  if (
    attributes !== undefined &&
    asString(attributes.url) !== undefined &&
    asString(attributes.title) !== undefined
  ) {
    out.push(object);
    return;
  }
  for (const child of Object.values(object)) {
    if (typeof child === "object" && child !== null) {
      collectListingItems(child, out);
    }
  }
}

function mapSearchItem(item: JsonObject): ListingSummary | null {
  const id = asString(item.id) ?? asNumber(item.id)?.toString();
  if (id === undefined || id.length === 0) {
    return null;
  }
  const attributes = asObject(item.attributes);
  const title = asString(attributes?.title);
  if (attributes === undefined || title === undefined) {
    return null;
  }
  const prices = parsePrices(attributes.price);
  const location = parseLocation(asString(attributes.location));

  return {
    token: id,
    title: sanitizeText(title),
    url: normalizeListingUrl(asString(attributes.url), id),
    price: primaryPrice(prices),
    prices,
    city: location.city === null ? null : sanitizeText(location.city),
    neighborhood: location.neighborhood === null ? null : sanitizeText(location.neighborhood),
    posted_time: asString(attributes.timePassedLabel) ?? null,
    image_count: asNumber(attributes.imageCount) ?? null,
    category_id: asNumber(attributes.categoryId) ?? null,
  };
}

export async function searchListings(input: SearchInput): Promise<SearchResult> {
  const city: City | undefined = resolveCity(input.city);
  if (city === undefined) {
    throw new SheypoorError(
      `Unknown city "${input.city}". Call sheypoor_list_cities for supported cities, or pass a city slug such as "tehran".`,
    );
  }

  const query = input.query.trim();
  if (query.length === 0) {
    throw new SheypoorError("query must not be empty. Pass a keyword to search for.");
  }

  if (input.min_price !== undefined && input.min_price < 0) {
    throw new SheypoorError("min_price must be 0 or more Toman.");
  }
  if (input.max_price !== undefined && input.max_price < 0) {
    throw new SheypoorError("max_price must be 0 or more Toman.");
  }
  if (
    input.min_price !== undefined &&
    input.max_price !== undefined &&
    input.min_price > input.max_price
  ) {
    throw new SheypoorError("min_price cannot be greater than max_price.");
  }

  const page = input.page ?? 1;
  if (!Number.isInteger(page) || page < 1 || page > MAX_PAGE) {
    throw new SheypoorError(`page must be an integer from 1 to ${MAX_PAGE}.`);
  }

  const rawCategory = input.category?.trim() ?? "";
  const category = rawCategory.length > 0 ? normalizeCategory(rawCategory) : "";
  if (category.length > 0 && !/^[a-z0-9][a-z0-9-]*$/.test(category)) {
    throw new SheypoorError(
      `Unknown category "${rawCategory}". Call sheypoor_list_categories for top-level slugs, or pass an English slug such as "real-estate" or "houses-apartments-for-sale".`,
    );
  }

  const path =
    category.length > 0
      ? `/search/${encodeURIComponent(city.slug)}/${encodeURIComponent(category)}`
      : `/search/${encodeURIComponent(city.slug)}`;
  const url = new URL(`${API_BASE}${path}`);
  url.searchParams.set("q", query);
  if (page > 1) {
    url.searchParams.set("page", String(page));
  }
  if (input.min_price !== undefined) {
    url.searchParams.set("mnp", String(input.min_price));
  }
  if (input.max_price !== undefined) {
    url.searchParams.set("mxp", String(input.max_price));
  }

  const response = asObject(await fetchJson(url.toString()));
  if (response === undefined) {
    throw new SheypoorError("Sheypoor returned an unexpected search response. Try again.");
  }
  const data = asArray(response.data);
  if (data === undefined) {
    throw new SheypoorError(
      "Sheypoor returned a search response without a data array. Try again; if it keeps happening, the public endpoint may have changed.",
    );
  }

  const items: JsonObject[] = [];
  collectListingItems(data, items);

  const seen = new Set<string>();
  const listings: ListingSummary[] = [];
  for (const item of items) {
    const mapped = mapSearchItem(item);
    if (mapped === null || seen.has(mapped.token)) {
      continue;
    }
    seen.add(mapped.token);
    listings.push(mapped);
  }

  const meta = asObject(response.meta);
  const total = asNumber(meta?.total) ?? null;
  const itemsPerPage = asNumber(meta?.items_per_page) ?? 24;

  return {
    source: SOURCE,
    retrieved_at: new Date().toISOString(),
    page,
    has_more: total !== null && page * itemsPerPage < total,
    count: listings.length,
    total,
    listings,
    request: {
      query,
      city: city.name,
      city_slug: city.slug,
      category: category.length > 0 ? category : null,
      min_price_toman: input.min_price ?? null,
      max_price_toman: input.max_price ?? null,
    },
  };
}

// ---------------------------------------------------------------------------
// Single listing
// ---------------------------------------------------------------------------

export interface ListingDetail {
  source: string;
  retrieved_at: string;
  token: string;
  url: string;
  title: string;
  description: string;
  price: PriceEntry | null;
  prices: PriceEntry[];
  location: {
    province: string | null;
    city: string | null;
    neighborhood: string | null;
  };
  category: {
    id: number | null;
    top_id: number | null;
    breadcrumb: string[];
  };
  attributes: Array<{ name: string; value: string }>;
  image_count: number;
  posted_time: string | null;
  added_at: string | null;
}

export function extractToken(input: string): string {
  const trimmed = input.trim();
  if (trimmed.length === 0) {
    throw new SheypoorError(
      "A listing token or sheypoor.com URL is required. Example: https://www.sheypoor.com/v/title-123456789.html",
    );
  }

  if (/^\d{4,20}$/.test(trimmed)) {
    return trimmed;
  }

  if (!/[/:]/.test(trimmed)) {
    throw new SheypoorError(
      `"${trimmed}" is not a valid Sheypoor listing token. Pass the numeric token or the full sheypoor.com URL.`,
    );
  }

  const candidate = /^[a-z]+:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  let url: URL;
  try {
    url = new URL(candidate);
  } catch {
    throw new SheypoorError(
      `Could not parse "${trimmed}" as a URL. Pass the numeric token or a sheypoor.com listing URL.`,
    );
  }

  if (!/(^|\.)sheypoor\.com$/i.test(url.hostname)) {
    throw new SheypoorError(
      `Only sheypoor.com links are accepted, not "${url.hostname}". Pass a sheypoor.com listing URL or the numeric token alone.`,
    );
  }

  const parts = url.pathname.split("/").filter((part) => part.length > 0);
  if (!parts.includes("v")) {
    throw new SheypoorError(
      "That sheypoor.com URL does not contain a listing token. Expected a URL like https://www.sheypoor.com/v/title-123456789.html.",
    );
  }

  const last = decodeURIComponent(parts.at(-1) ?? "");
  const match = /(\d{4,20})(?:\.html?)?$/i.exec(last);
  const token = match?.[1];
  if (token === undefined) {
    throw new SheypoorError(
      "That sheypoor.com URL does not contain a numeric listing token. Expected a URL like https://www.sheypoor.com/v/title-123456789.html.",
    );
  }
  return token;
}

function readBreadcrumbs(value: unknown): {
  province: string | null;
  city: string | null;
  neighborhood: string | null;
  categories: string[];
} {
  const array = asArray(value) ?? [];
  let province: string | null = null;
  let city: string | null = null;
  let neighborhood: string | null = null;
  const categories: string[] = [];

  for (const item of array) {
    const object = asObject(item);
    const type = asString(object?.type);
    const title = asString(object?.title)?.trim();
    if (title === undefined || title.length === 0) {
      continue;
    }
    if (type === "region") {
      province = title;
    } else if (type === "city") {
      city = title;
    } else if (type === "neighbourhood" || type === "neighborhood") {
      neighborhood = title;
    } else if (type === "category") {
      categories.push(title);
    }
  }

  return { province, city, neighborhood, categories };
}

export async function getListing(input: string): Promise<ListingDetail> {
  const token = extractToken(input);
  const url = `${API_BASE}/listings/${encodeURIComponent(token)}`;
  const response = asObject(
    await fetchJson(url, {
      notFoundMessage:
        "Listing not found (HTTP 404). The token may be wrong or the listing may have been removed. Check the token or sheypoor.com URL and try again.",
    }),
  );

  const data = asObject(response?.data);
  const attributes = asObject(data?.attributes);
  if (data === undefined || attributes === undefined) {
    throw new SheypoorError("Sheypoor returned an unexpected listing response. Try again.");
  }

  const title = asString(attributes.title)?.trim() ?? "";
  const htmlDescription = asString(attributes.description) ?? "";
  const description = sanitizeText(stripHtml(htmlDescription));

  let prices = parsePrices(attributes.price);
  if (prices.length === 0) {
    prices = pricesFromAttributes(attributes.attributes);
  }

  const breadcrumb = readBreadcrumbs(attributes.breadcrumbs);
  let location = {
    province: breadcrumb.province,
    city: breadcrumb.city,
    neighborhood: breadcrumb.neighborhood,
  };
  if (location.city === null && location.neighborhood === null) {
    const fallback = parseLocation(asString(attributes.location));
    location = { province: null, city: fallback.city, neighborhood: fallback.neighborhood };
  }

  const attributeEntries: Array<{ name: string; value: string }> = [];
  for (const item of asArray(attributes.attributes) ?? []) {
    const object = asObject(item);
    const name = asString(object?.key)?.trim();
    const value = asString(object?.value)?.trim();
    if (name === undefined || value === undefined || name.length === 0 || value.length === 0) {
      continue;
    }
    if (isPriceAttribute(name)) {
      continue;
    }
    attributeEntries.push({
      name: sanitizeText(name),
      value: sanitizeText(value),
    });
  }

  const imageCount = asNumber(attributes.imageCount) ?? asArray(attributes.images)?.length ?? 0;

  return {
    source: SOURCE,
    retrieved_at: new Date().toISOString(),
    token,
    url: normalizeListingUrl(asString(attributes.url), token),
    title: sanitizeText(title),
    description,
    price: primaryPrice(prices),
    prices,
    location,
    category: {
      id: asNumber(attributes.categoryId) ?? null,
      top_id: asNumber(attributes.topCategoryId) ?? null,
      breadcrumb: breadcrumb.categories.map((name) => sanitizeText(name)),
    },
    attributes: attributeEntries,
    image_count: imageCount,
    posted_time: asString(attributes.timePassedLabel) ?? null,
    added_at: asString(attributes.addedAt) ?? null,
  };
}

// ---------------------------------------------------------------------------
// Static lists
// ---------------------------------------------------------------------------

export function listCategories(): {
  source: string;
  retrieved_at: string;
  note: string;
  categories: Array<{ id: string; slug: string; name: string; name_en: string }>;
} {
  return {
    source: "maintained list verified against sheypoor.com on 2026-12-13",
    retrieved_at: new Date().toISOString(),
    note: "Top-level Sheypoor categories read from the public /api/v10.0.0/categories/compact endpoint. Sheypoor may add or rename categories. Subcategory slugs (for example houses-apartments-for-sale or house-apartment-for-rent) are accepted by sheypoor_search_listings category.",
    categories: CATEGORIES.map((category) => ({
      id: category.id,
      slug: category.slug,
      name: category.name,
      name_en: category.name_en,
    })),
  };
}

export function listCities(): {
  source: string;
  retrieved_at: string;
  note: string;
  cities: Array<{ slug: string; name: string; aliases: string[] }>;
} {
  return {
    source: "maintained list verified against sheypoor.com on 2026-12-13",
    retrieved_at: new Date().toISOString(),
    note: "Common Sheypoor cities, verified by fetching sheypoor.com/s/<slug> and calling the public search API for each slug. Sheypoor covers more places; sheypoor_search_listings currently accepts a city from this list.",
    cities: CITIES.map((city) => ({
      slug: city.slug,
      name: city.name,
      aliases: city.aliases ?? [],
    })),
  };
}
