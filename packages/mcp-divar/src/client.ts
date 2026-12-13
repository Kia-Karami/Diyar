import {
  CATEGORIES as CATEGORY_LIST,
  CITIES,
  normalizeCategory,
  resolveCity,
  type City,
} from "./constants.js";

const API_BASE = "https://api.divar.ir";
const USER_AGENT = "diyar-mcp/divar (+https://github.com/Kia-Karami/Diyar)";
const CACHE_TTL_MS = 60_000;
const MAX_RETRIES = 2;
const RETRY_BASE_MS = 400;
const MAX_PAGE = 20;
const SOURCE = "api.divar.ir (public web API)";

export class DivarError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "DivarError";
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
      const message = asString(parsed?.message);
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
  cacheKey: string;
  notFoundMessage?: string;
}

async function fetchJson(path: string, init: RequestInit, options: FetchOptions): Promise<unknown> {
  const cached = cacheGet(options.cacheKey);
  if (cached !== undefined) {
    return cached;
  }

  for (let attempt = 0; attempt <= MAX_RETRIES; attempt += 1) {
    let response: Response;
    try {
      const headers = new Headers(init.headers);
      headers.set("Accept", "application/json");
      headers.set("User-Agent", USER_AGENT);
      response = await fetch(`${API_BASE}${path}`, {
        ...init,
        headers,
        signal: AbortSignal.timeout(15_000),
      });
    } catch (error: unknown) {
      const timedOut = error instanceof Error && error.name === "TimeoutError";
      throw new DivarError(
        timedOut
          ? "Divar did not respond within 15 seconds. Check your connection and try again."
          : "Could not reach Divar. Check your internet connection and try again.",
      );
    }

    if (response.status === 429 || response.status >= 500) {
      if (attempt < MAX_RETRIES) {
        await sleep(retryDelay(response, attempt));
        continue;
      }
      const what =
        response.status === 429
          ? "Divar is rate-limiting requests (HTTP 429) after 3 attempts. Wait a minute and try again."
          : `Divar returned a server error (HTTP ${response.status}) after 3 attempts. Try again later.`;
      throw new DivarError(what);
    }

    if (response.status === 404 && options.notFoundMessage !== undefined) {
      throw new DivarError(options.notFoundMessage);
    }

    if (!response.ok) {
      const apiMessage = await readApiMessage(response);
      const detail = apiMessage === undefined ? "" : `: ${apiMessage}`;
      throw new DivarError(
        `Divar returned HTTP ${response.status}${detail}. Check the city, category and listing token, then try again.`,
      );
    }

    let text: string;
    try {
      text = await response.text();
    } catch {
      throw new DivarError("The Divar response was cut off while reading it. Try again.");
    }

    let data: unknown;
    try {
      data = JSON.parse(text);
    } catch {
      throw new DivarError(
        "Divar returned a malformed response (invalid JSON). Try again; if it keeps happening, the public endpoint may have changed.",
      );
    }

    cacheSet(options.cacheKey, data);
    return data;
  }

  throw new DivarError("Divar request failed after retries. Try again later.");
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

/**
 * Extract a Toman amount from a Divar price string. Returns undefined for
 * labels such as "رهن کامل" or "بله". Persian and Arabic digits are supported.
 */
export function parseToman(text: string | undefined): number | undefined {
  if (text === undefined) {
    return undefined;
  }
  const normalized = toLatinDigits(text)
    .replace(/[,،٬‌‎‏\s]/g, "")
    .replace(/[^\d.]/g, "");
  if (normalized.length < 3) {
    return undefined;
  }
  const value = Number(normalized);
  return Number.isFinite(value) ? value : undefined;
}

const CONTACT_REMOVED = "[contact removed]";
const ADDRESS_REMOVED = "[address removed]";

/**
 * Remove the contact details Divar sellers tend to put in free text: phone
 * numbers, e-mail, links, social handles, and lines that are clearly a postal
 * address. This is a heuristic, not a guarantee.
 */
export function sanitizeText(text: string): string {
  const digits = "[0-9۰-۹٠-٩]";
  const sep = "[\\s\\-().]";
  const prefix = `(?:\\+${digits}{2}|${digits}{3}8|${digits}8|${digits})`;
  let out = text.replace(
    new RegExp(
      `${prefix}(?:9${digits}{2}|${digits}{2,3})${sep}?${digits}{3,4}${sep}?${digits}{4}`,
      "g",
    ),
    CONTACT_REMOVED,
  );
  out = out.replace(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, CONTACT_REMOVED);
  out = out.replace(/(?:https?:\/\/|www\.)\S+/gi, CONTACT_REMOVED);
  out = out.replace(
    /(?:t\.me|telegram\.me|wa\.me|instagram\.com|rubika\.ir|ble\.ir)\/\S+/gi,
    CONTACT_REMOVED,
  );
  out = out.replace(/(^|\s)@[A-Za-z0-9_.]{3,}/g, `$1${CONTACT_REMOVED}`);

  out = out
    .split("\n")
    .map((line) => {
      if (/(آدرس|نشانی)\s*[:：]/.test(line)) {
        return ADDRESS_REMOVED;
      }
      const hasAddressWord = /(پلاک|خیابان|کوچه|بلوار|میدان|بزرگراه|اتوبان)/.test(line);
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
  title: string | null;
  url: string;
  price_text: string | null;
  price_toman: number | null;
  deposit_text: string | null;
  deposit_toman: number | null;
  city: string | null;
  neighborhood: string | null;
  posted_at: string | null;
  image_count: number | null;
}

export interface SearchResult {
  source: string;
  retrieved_at: string;
  page: number;
  has_more: boolean;
  count: number;
  listings: ListingSummary[];
  request: {
    query: string;
    city: string;
    city_id: string;
    category: string | null;
    min_price_toman: number | null;
    max_price_toman: number | null;
    price_field: "price" | "rent" | null;
  };
}

interface SearchBody {
  city_ids: string[];
  search_data: {
    form_data: {
      data: Record<string, unknown>;
    };
    query?: string;
  };
  pagination_data?: JsonObject;
}

function buildSearchData(
  category: string | undefined,
  minPrice: number | undefined,
  maxPrice: number | undefined,
): { data: Record<string, unknown>; priceField: "price" | "rent" | null } {
  const data: Record<string, unknown> = {};
  if (category !== undefined && category.length > 0) {
    data.category = { str: { value: category } };
  }

  if (minPrice !== undefined || maxPrice !== undefined) {
    const range: Record<string, number> = {};
    if (minPrice !== undefined) {
      range.minimum = minPrice;
    }
    if (maxPrice !== undefined) {
      range.maximum = maxPrice;
    }
    // Rental categories filter on the monthly rent; sale categories on price.
    const priceField = category !== undefined && category.endsWith("-rent") ? "rent" : "price";
    data[priceField] = { number_range: range };
    return { data, priceField };
  }

  return { data, priceField: null };
}

function mapSearchRow(widget: unknown): ListingSummary | null {
  const widgetObject = asObject(widget);
  const data = asObject(widgetObject?.data);
  if (data === undefined) {
    return null;
  }
  const action = asObject(data.action);
  const payload = asObject(action?.payload);
  const token = asString(data.token) ?? asString(payload?.token);
  if (token === undefined || token.length === 0) {
    return null;
  }
  const webInfo = asObject(payload?.web_info);
  const actionLog = asObject(widgetObject?.action_log);
  const serverInfo = asObject(actionLog?.server_side_info);
  const info = asObject(serverInfo?.info);

  const priceText = asString(data.middle_description_text) ?? null;
  const depositText = asString(data.top_description_text) ?? null;

  return {
    token,
    title: asString(data.title) === undefined ? null : sanitizeText(asString(data.title) ?? ""),
    url: `https://divar.ir/v/${token}`,
    price_text: priceText,
    price_toman: parseToman(priceText ?? undefined) ?? null,
    deposit_text: depositText,
    deposit_toman: parseToman(depositText ?? undefined) ?? null,
    city: asString(webInfo?.city_persian) ?? null,
    neighborhood: asString(webInfo?.district_persian) ?? null,
    posted_at: asString(info?.sort_date) ?? null,
    image_count: asNumber(data.image_count) ?? null,
  };
}

export async function searchListings(input: SearchInput): Promise<SearchResult> {
  const city: City | undefined = resolveCity(input.city);
  if (city === undefined) {
    throw new DivarError(
      `Unknown city "${input.city}". Call divar_list_cities for supported cities, or pass a city id such as "1".`,
    );
  }

  if (input.min_price !== undefined && input.min_price < 0) {
    throw new DivarError("min_price must be 0 or more Toman.");
  }
  if (input.max_price !== undefined && input.max_price < 0) {
    throw new DivarError("max_price must be 0 or more Toman.");
  }
  if (
    input.min_price !== undefined &&
    input.max_price !== undefined &&
    input.min_price > input.max_price
  ) {
    throw new DivarError("min_price cannot be greater than max_price.");
  }

  const page = input.page ?? 1;
  if (!Number.isInteger(page) || page < 1 || page > MAX_PAGE) {
    throw new DivarError(`page must be an integer from 1 to ${MAX_PAGE}.`);
  }

  const rawCategory = input.category?.trim() ?? "";
  const category = rawCategory.length > 0 ? normalizeCategory(rawCategory) : "";
  const { data, priceField } = buildSearchData(
    category.length > 0 ? category : undefined,
    input.min_price,
    input.max_price,
  );

  const query = input.query.trim();
  const body: SearchBody = {
    city_ids: [city.id],
    search_data: {
      form_data: { data },
      ...(query.length > 0 ? { query } : {}),
    },
  };

  let response = asObject(
    await fetchJson(
      "/v8/postlist/w/search",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      },
      { cacheKey: `search:${JSON.stringify(body)}` },
    ),
  );

  // Divar paginates with a cursor object, not a page number. Walk forward
  // using the pagination_data from each response.
  for (let current = 1; current < page; current += 1) {
    const pagination = asObject(response?.pagination);
    const paginationData = asObject(pagination?.data);
    if (pagination?.has_next_page !== true || paginationData === undefined) {
      throw new DivarError(
        `Page ${page} is past the last available page. Try a smaller page number.`,
      );
    }
    body.pagination_data = paginationData;
    response = asObject(
      await fetchJson(
        "/v8/postlist/w/search",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        },
        { cacheKey: `search:${JSON.stringify(body)}` },
      ),
    );
  }

  const widgets = asArray(response?.list_widgets) ?? [];
  const listings: ListingSummary[] = [];
  for (const widget of widgets) {
    const widgetObject = asObject(widget);
    if (widgetObject?.widget_type !== "POST_ROW") {
      continue;
    }
    const mapped = mapSearchRow(widget);
    if (mapped !== null) {
      listings.push(mapped);
    }
  }

  const pagination = asObject(response?.pagination);

  return {
    source: SOURCE,
    retrieved_at: new Date().toISOString(),
    page,
    has_more: pagination?.has_next_page === true,
    count: listings.length,
    listings,
    request: {
      query,
      city: city.name,
      city_id: city.id,
      category: category.length > 0 ? category : null,
      min_price_toman: input.min_price ?? null,
      max_price_toman: input.max_price ?? null,
      price_field: priceField,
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
  title: string | null;
  description: string;
  price: { raw: string; amount_toman: number } | null;
  deposit: { raw: string; amount_toman: number } | null;
  rent: { raw: string; amount_toman: number } | null;
  location: {
    city: string | null;
    city_slug: string | null;
    neighborhood: string | null;
  };
  category: {
    slug: string | null;
    name: string | null;
    breadcrumb: string[];
  };
  attributes: Array<{ name: string; value: string }>;
  features: string[];
  image_count: number;
  posted_time: string | null;
}

interface Section {
  section_name?: unknown;
  widgets?: unknown;
}

export function extractToken(input: string): string {
  const trimmed = input.trim();
  if (trimmed.length === 0) {
    throw new DivarError(
      "A listing token or divar.ir URL is required. Example: https://divar.ir/v/abc123",
    );
  }

  if (!/[/:]/.test(trimmed)) {
    if (!/^[A-Za-z0-9_-]{4,32}$/.test(trimmed)) {
      throw new DivarError(
        `"${trimmed}" is not a valid Divar listing token. Pass the token or the full divar.ir URL.`,
      );
    }
    return trimmed;
  }

  const candidate = /^[a-z]+:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  let url: URL;
  try {
    url = new URL(candidate);
  } catch {
    throw new DivarError(
      `Could not parse "${trimmed}" as a URL. Pass the token or a divar.ir listing URL.`,
    );
  }

  if (!/(^|\.)divar\.ir$/i.test(url.hostname)) {
    throw new DivarError(
      `Only divar.ir links are accepted, not "${url.hostname}". Pass a divar.ir listing URL or the token alone.`,
    );
  }

  const parts = url.pathname.split("/").filter((part) => part.length > 0);
  const token = parts.at(-1);
  if (!parts.includes("v") || token === undefined || !/^[A-Za-z0-9_-]{4,32}$/.test(token)) {
    throw new DivarError(
      "That divar.ir URL does not contain a listing token. Expected a URL like https://divar.ir/v/abc123.",
    );
  }
  return token;
}

function priceValue(value: unknown): { raw: string; amount_toman: number } | null {
  const raw = asString(value);
  if (raw === undefined) {
    return null;
  }
  const amount = parseToman(raw);
  return amount === undefined ? null : { raw, amount_toman: amount };
}

function sliderValue(value: unknown): { raw: string; amount_toman: number } | null {
  const object = asObject(value);
  const raw = asString(object?.value);
  if (raw === undefined) {
    return null;
  }
  const amount = Number(toLatinDigits(raw).replace(/[^\d.]/g, ""));
  return Number.isFinite(amount) ? { raw, amount_toman: amount } : null;
}

export async function getListing(input: string): Promise<ListingDetail> {
  const token = extractToken(input);
  const response = asObject(
    await fetchJson(
      `/v8/posts-v2/web/${encodeURIComponent(token)}`,
      { method: "GET" },
      {
        cacheKey: `listing:${token}`,
        notFoundMessage:
          "Listing not found (HTTP 404). The token may be wrong or the listing may have been removed. Check the token or divar.ir URL and try again.",
      },
    ),
  );

  if (response === undefined) {
    throw new DivarError("Divar returned an unexpected listing response. Try again.");
  }

  const sections = asArray(response.sections) ?? [];
  const parsedSections: Section[] = sections.map((section) => {
    const object = asObject(section);
    return {
      section_name: object?.section_name,
      widgets: object?.widgets,
    };
  });

  let title: string | null = null;
  let postedTime: string | null = null;
  const descriptionParts: string[] = [];
  const attributes: Array<{ name: string; value: string }> = [];
  const features: string[] = [];
  let price: { raw: string; amount_toman: number } | null = null;
  let deposit: { raw: string; amount_toman: number } | null = null;
  let rent: { raw: string; amount_toman: number } | null = null;
  let imageCount = 0;

  for (const section of parsedSections) {
    const sectionName = asString(section.section_name);
    const widgets = asArray(section.widgets) ?? [];

    for (const widget of widgets) {
      const widgetObject = asObject(widget);
      if (widgetObject === undefined) {
        continue;
      }
      const widgetType = asString(widgetObject.widget_type);
      const data = asObject(widgetObject.data);
      if (widgetType === undefined || data === undefined) {
        continue;
      }

      if (widgetType === "LEGEND_TITLE_ROW") {
        title = asString(data.title) ?? title;
      }

      if (widgetType === "EXPANDABLE_SECTION" && postedTime === null) {
        const heading = asString(data.title);
        if (heading !== undefined) {
          postedTime = heading.split(" در ")[0]?.trim() ?? null;
        }
      }

      if (sectionName === "DESCRIPTION" && widgetType === "DESCRIPTION_ROW") {
        const text = asString(data.text);
        if (text !== undefined && text.trim().length > 0) {
          descriptionParts.push(text);
        }
      }

      if (widgetType === "IMAGE_CAROUSEL" && imageCount === 0) {
        imageCount = asArray(data.items)?.length ?? 0;
      }

      if (widgetType === "RENT_SLIDER") {
        deposit = sliderValue(data.credit) ?? deposit;
        rent = sliderValue(data.rent) ?? rent;
      }

      if (widgetType === "UNEXPANDABLE_ROW") {
        const name = asString(data.title);
        const value = asString(data.value);
        if (name === undefined) {
          continue;
        }
        if (name === "قیمت" || name === "قیمت کل" || name === "قیمت فروش") {
          price = priceValue(data.value) ?? price;
          continue;
        }
        if (value !== undefined && value.trim().length > 0) {
          attributes.push({
            name: sanitizeText(name),
            value: sanitizeText(value),
          });
        }
      }

      if (widgetType === "GROUP_FEATURE_ROW") {
        for (const item of asArray(data.items) ?? []) {
          const itemObject = asObject(item);
          const name = asString(itemObject?.title);
          if (name !== undefined && name.trim().length > 0) {
            features.push(sanitizeText(name));
          }
        }
      }
    }
  }

  const seo = asObject(response.seo);
  const webInfo = asObject(seo?.web_info);
  const city = asObject(response.city);
  const breadcrumb = (asArray(seo?.bread_crumb) ?? [])
    .map((item) => asString(asObject(item)?.name))
    .filter((name): name is string => name !== undefined);

  const categorySlug = asString(response.category) ?? null;
  const categoryName = asString(webInfo?.category_slug_persian) ?? breadcrumb.at(-1) ?? null;

  const description = sanitizeText(descriptionParts.join("\n\n"));

  return {
    source: SOURCE,
    retrieved_at: new Date().toISOString(),
    token,
    url: `https://divar.ir/v/${token}`,
    title:
      title === null
        ? asString(webInfo?.title) === undefined
          ? null
          : sanitizeText(asString(webInfo?.title) ?? "")
        : sanitizeText(title),
    description,
    price,
    deposit,
    rent,
    location: {
      city: asString(city?.name) ?? asString(webInfo?.city_persian) ?? null,
      city_slug: asString(city?.second_slug) ?? null,
      neighborhood: asString(webInfo?.district_persian) ?? null,
    },
    category: {
      slug: categorySlug,
      name: categoryName,
      breadcrumb,
    },
    attributes,
    features,
    image_count: imageCount,
    posted_time: postedTime,
  };
}

// ---------------------------------------------------------------------------
// Static lists
// ---------------------------------------------------------------------------

export function listCategories(): {
  source: string;
  retrieved_at: string;
  note: string;
  categories: Array<{ value: string; name: string; name_en: string; aliases: string[] }>;
} {
  // Avoid an import cycle in the type-only position.
  const categories = CATEGORY_LIST.map((category) => ({
    value: category.value,
    name: category.name,
    name_en: category.name_en,
    aliases: category.aliases ?? [],
  }));
  return {
    source: "maintained list verified against api.divar.ir",
    retrieved_at: new Date().toISOString(),
    note: "Top-level Divar categories verified against the public search API on 2026-12-13. Divar may add or rename categories. Subcategories (for example apartment-rent, apartment-sell) are accepted by divar_search_listings category.",
    categories,
  };
}

export function listCities(): {
  source: string;
  retrieved_at: string;
  note: string;
  cities: City[];
} {
  return {
    source: "maintained list verified against api.divar.ir",
    retrieved_at: new Date().toISOString(),
    note: "Common cities with ids and site slugs, verified live on 2026-12-13. Divar covers more places; divar_search_listings also accepts a city id, name or slug.",
    cities: CITIES.map((city) => ({ ...city })),
  };
}
