const API_BASE = "https://bama.ir";
const SEARCH_PATH = "/cad/api/search";
const DETAIL_PATH = "/cad/api/detail";
const PRICE_PATH = "/cad/api/price/detail";
const FILTER_PATH = "/cad/api/filter/vehicle";
const REGION_PATH = "/gen/api/filters/region";
const USER_AGENT = "diyar-mcp/bama (+https://github.com/Kia-Karami/Diyar)";
const CACHE_TTL_MS = 60_000;
const MAX_RETRIES = 2;
const RETRY_BASE_MS = 400;
const MAX_PAGE = 20;
const SOURCE = "bama.ir (public web API, unofficial)";
const CONTACT_REMOVED = "[contact removed]";
const ADDRESS_REMOVED = "[address removed]";

export class BamaError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "BamaError";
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
      const errors = asArray(parsed?.errors)
        ?.map((item) => asString(item))
        .filter((item): item is string => item !== undefined);
      if (errors !== undefined && errors.length > 0) {
        return errors.join("; ").slice(0, 300);
      }
      const message = asString(parsed?.message);
      if (message !== undefined && message.length > 0) {
        return message.slice(0, 300);
      }
    } catch {
      // Not JSON; fall through to the short text form.
    }
    const compact = text.replace(/\s+/g, " ").trim();
    return compact.length > 0 ? compact.slice(0, 300) : undefined;
  } catch {
    return undefined;
  }
}

function assertApiStatus(data: unknown, what: string): JsonObject {
  const object = asObject(data);
  if (object === undefined) {
    throw new BamaError(`${what} returned an unexpected response. Try again.`);
  }
  if (object.status === false) {
    const errors = asArray(object.errors)
      ?.map((item) => asString(item))
      .filter((item): item is string => item !== undefined);
    const detail = errors !== undefined && errors.length > 0 ? `: ${errors.join("; ")}` : "";
    throw new BamaError(`${what} failed${detail}. Try again in a moment.`);
  }
  return object;
}

interface FetchOptions {
  notFoundMessage?: string;
}

async function fetchJson(
  path: string,
  params: Record<string, string | number | undefined>,
  options: FetchOptions = {},
): Promise<unknown> {
  const url = new URL(path, API_BASE);
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== "") {
      url.searchParams.set(key, String(value));
    }
  }

  const cacheKey = url.toString();
  const cached = cacheGet(cacheKey);
  if (cached !== undefined) {
    return cached;
  }

  for (let attempt = 0; attempt <= MAX_RETRIES; attempt += 1) {
    let response: Response;
    try {
      response = await fetch(cacheKey, {
        method: "GET",
        headers: {
          Accept: "application/json",
          "User-Agent": USER_AGENT,
        },
        signal: AbortSignal.timeout(15_000),
      });
    } catch (error: unknown) {
      const timedOut = error instanceof Error && error.name === "TimeoutError";
      throw new BamaError(
        timedOut
          ? "Bama did not respond within 15 seconds. Check your connection and try again."
          : "Could not reach Bama. Check your internet connection and try again.",
      );
    }

    if (response.status === 429 || response.status >= 500) {
      if (attempt < MAX_RETRIES) {
        await sleep(retryDelay(response, attempt));
        continue;
      }
      const what =
        response.status === 429
          ? "Bama is rate-limiting requests (HTTP 429) after 3 attempts. Wait a minute and try again."
          : `Bama returned a server error (HTTP ${response.status}) after 3 attempts. Try again later.`;
      throw new BamaError(what);
    }

    if (response.status === 404 && options.notFoundMessage !== undefined) {
      throw new BamaError(options.notFoundMessage);
    }

    if (!response.ok) {
      const apiMessage = await readApiMessage(response);
      const detail = apiMessage === undefined ? "" : `: ${apiMessage}`;
      throw new BamaError(
        `Bama returned HTTP ${response.status}${detail}. Check the brand, model and listing id, then try again.`,
      );
    }

    let text: string;
    try {
      text = await response.text();
    } catch {
      throw new BamaError("The Bama response was cut off while reading it. Try again.");
    }

    let data: unknown;
    try {
      data = JSON.parse(text);
    } catch {
      throw new BamaError(
        "Bama returned a malformed response (invalid JSON). Try again; if it keeps happening, the public endpoint may have changed.",
      );
    }

    cacheSet(cacheKey, data);
    return data;
  }

  throw new BamaError("Bama request failed after retries. Try again later.");
}

// ---------------------------------------------------------------------------
// Digits, prices, mileage and text safety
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

export function toLatinDigits(text: string): string {
  return text.replace(/[۰-۹٠-٩]/g, (digit) => DIGIT_MAP[digit] ?? digit);
}

/**
 * Parse a Bama price into Toman. Bama publishes full Toman amounts with Latin
 * separators, for example "5,200,000,000". Persian and Arabic digits are also
 * accepted. Returns undefined when no number can be read.
 */
export function parseToman(value: string | number | undefined): number | undefined {
  if (value === undefined) {
    return undefined;
  }
  if (typeof value === "number") {
    return Number.isFinite(value) && value >= 0 ? value : undefined;
  }
  const normalized = toLatinDigits(value).replace(/[^\d]/g, "");
  if (normalized.length === 0) {
    return undefined;
  }
  const amount = Number(normalized);
  return Number.isFinite(amount) ? amount : undefined;
}

/**
 * Parse a Bama mileage string into kilometres. "صفر کیلومتر" (zero kilometre,
 * a new car) becomes 0; "80,000 km" becomes 80000.
 */
export function parseMileage(value: string | undefined): number | undefined {
  if (value === undefined) {
    return undefined;
  }
  if (/صفر\s*کیلومتر/.test(value)) {
    return 0;
  }
  const match = toLatinDigits(value)
    .replace(/,/g, "")
    .match(/(\d+(?:\.\d+)?)/);
  if (match === null) {
    return undefined;
  }
  const amount = Number(match[1]);
  return Number.isFinite(amount) ? Math.round(amount) : undefined;
}

export function parseYear(value: string | undefined): number | undefined {
  if (value === undefined) {
    return undefined;
  }
  const match = toLatinDigits(value).match(/(\d{4})/);
  if (match === null) {
    return undefined;
  }
  const year = Number(match[1]);
  return Number.isFinite(year) ? year : undefined;
}

/**
 * Remove contact details sellers put in free text: phone numbers, e-mail,
 * links, social handles, and lines that are clearly a postal address. This is
 * a heuristic, not a guarantee.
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
      if (/(تماس|شماره تماس)\s*[:：]/.test(line)) {
        return CONTACT_REMOVED;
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

export function splitLocation(location: string | undefined): {
  city: string | null;
  neighborhood: string | null;
} {
  if (location === undefined || location.trim().length === 0) {
    return { city: null, neighborhood: null };
  }
  const parts = location
    .split(/\s*\/\s*/)
    .map((part) => part.trim())
    .filter((part) => part.length > 0);
  return {
    city: parts[0] ?? null,
    neighborhood: parts[1] ?? null,
  };
}

// ---------------------------------------------------------------------------
// Vehicle and region resolvers
// ---------------------------------------------------------------------------

export interface VehicleModel {
  slug: string;
  value: string;
  name_fa: string;
}

export interface VehicleBrand {
  slug: string;
  name_fa: string;
  keywords: string;
  models: VehicleModel[];
}

interface RawVehicleBrand {
  slug: string;
  name_fa: string;
  keywords: string;
  models: VehicleModel[];
}

function normalizeForMatch(value: string): string {
  return toLatinDigits(value)
    .toLowerCase()
    .replace(/[‌‎‏]/g, " ")
    .replace(/[().،,؛;:ـ\-_/]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function parseVehicleFilters(data: unknown): VehicleBrand[] {
  const root = assertApiStatus(data, "Bama's brand catalog");
  const list = asArray(root.data) ?? [];
  const brands: RawVehicleBrand[] = [];

  for (const entry of list) {
    const brand = asObject(entry);
    if (brand === undefined || asString(brand.type) !== "brand") {
      continue;
    }
    const slug = asString(brand.value);
    if (slug === undefined) {
      continue;
    }
    const models: VehicleModel[] = [];
    for (const item of asArray(brand.items) ?? []) {
      const model = asObject(item);
      if (model === undefined || asString(model.type) !== "model") {
        continue;
      }
      const value = asString(model.value);
      const title = asString(model.title) ?? asString(model.text);
      if (value === undefined || title === undefined || !value.includes(",")) {
        continue;
      }
      const modelSlug = value.split(",").at(-1)?.trim();
      if (modelSlug === undefined || modelSlug.length === 0) {
        continue;
      }
      models.push({
        slug: modelSlug,
        value,
        name_fa: title,
      });
    }
    brands.push({
      slug,
      name_fa: asString(brand.title) ?? asString(brand.text) ?? slug,
      keywords: asString(brand.keywords) ?? "",
      models,
    });
  }

  return brands;
}

async function loadVehicleFilters(): Promise<VehicleBrand[]> {
  const data = await fetchJson(FILTER_PATH, {});
  return parseVehicleFilters(data);
}

function scoreMatch(haystack: string, needle: string): number {
  const hay = normalizeForMatch(haystack);
  const want = normalizeForMatch(needle);
  if (want.length === 0) {
    return 0;
  }
  if (hay === want) {
    return 100;
  }
  if (hay.endsWith(` ${want}`)) {
    return 80;
  }
  if (hay.includes(want)) {
    return 50;
  }
  if (want.includes(hay) && hay.length >= 2) {
    return 30;
  }
  return 0;
}

function isAsciiSlug(value: string): boolean {
  return /^[a-z0-9_-]+$/i.test(value);
}

export interface ResolvedVehicle {
  brand_slug?: string;
  brand_name?: string;
  model_slug?: string;
  model_name?: string;
  model_value?: string;
}

/**
 * Resolve user input (Persian name, English slug, or Bama "brand,model" value)
 * against Bama's public vehicle catalog. If the catalog cannot be loaded and
 * both inputs are ASCII slugs, use them directly so search still works.
 */
export async function resolveVehicle(
  brandInput: string | undefined,
  modelInput: string | undefined,
): Promise<ResolvedVehicle> {
  const brandText = brandInput?.trim();
  const modelText = modelInput?.trim();
  if (brandText === undefined && modelText === undefined) {
    return {};
  }

  let filters: VehicleBrand[];
  try {
    filters = await loadVehicleFilters();
  } catch (error: unknown) {
    const ascii =
      (brandText === undefined || isAsciiSlug(brandText)) &&
      (modelText === undefined || isAsciiSlug(modelText.replace(/,/g, "")));
    if (ascii) {
      const brandSlug = brandText?.toLowerCase();
      const modelSlug = modelText?.includes(",")
        ? modelText.split(",").at(-1)?.trim()
        : modelText?.toLowerCase();
      return {
        ...(brandSlug !== undefined ? { brand_slug: brandSlug } : {}),
        ...(modelSlug !== undefined ? { model_slug: modelSlug } : {}),
        ...(brandSlug !== undefined && modelSlug !== undefined
          ? { model_value: `${brandSlug},${modelSlug}` }
          : {}),
      };
    }
    throw error;
  }

  let brand: VehicleBrand | undefined;
  if (brandText !== undefined && brandText.length > 0) {
    let best: { brand: VehicleBrand; score: number } | undefined;
    for (const candidate of filters) {
      const score = Math.max(
        scoreMatch(candidate.slug, brandText),
        scoreMatch(candidate.name_fa, brandText),
        scoreMatch(candidate.keywords, brandText),
      );
      if (score > 0 && (best === undefined || score > best.score)) {
        best = { brand: candidate, score };
      }
    }
    if (best === undefined) {
      throw new BamaError(
        `Unknown brand "${brandText}". Call bama_list_brands to see the supported brands, then try again.`,
      );
    }
    brand = best.brand;
  }

  let model: VehicleModel | undefined;
  if (modelText !== undefined && modelText.length > 0) {
    const parts = modelText.split(",").map((part) => part.trim());
    const explicitBrand = parts.length > 1 ? parts[0] : undefined;
    const explicitModel = parts.length > 1 ? (parts[1] ?? modelText) : modelText;

    if (explicitBrand !== undefined) {
      const matchingBrand = filters.find(
        (candidate) => normalizeForMatch(candidate.slug) === normalizeForMatch(explicitBrand),
      );
      if (matchingBrand === undefined) {
        throw new BamaError(
          `Unknown brand "${explicitBrand}" in model value "${modelText}". Call bama_list_brands and use the brand and model values it returns.`,
        );
      }
      brand = matchingBrand;
    }

    const brandsToSearch = brand === undefined ? filters : [brand];
    const candidates: Array<{ brand: VehicleBrand; model: VehicleModel; score: number }> = [];
    for (const candidateBrand of brandsToSearch) {
      for (const candidateModel of candidateBrand.models) {
        const score = Math.max(
          scoreMatch(candidateModel.slug, explicitModel),
          scoreMatch(candidateModel.name_fa, explicitModel),
          scoreMatch(candidateModel.value, modelText),
        );
        if (score > 0) {
          candidates.push({ brand: candidateBrand, model: candidateModel, score });
        }
      }
    }

    candidates.sort((a, b) => b.score - a.score);
    const top = candidates[0];
    if (top === undefined) {
      const where = brand === undefined ? "any brand" : brand.name_fa;
      throw new BamaError(
        `Unknown model "${modelText}" for ${where}. Call bama_list_brands with the brand to see its model names and slugs, then try again.`,
      );
    }
    const tied = candidates.filter((candidate) => candidate.score === top.score);
    if (tied.length > 1 && brand === undefined) {
      const options = tied
        .slice(0, 5)
        .map((candidate) => `${candidate.brand.name_fa} ${candidate.model.name_fa}`)
        .join(", ");
      throw new BamaError(
        `Model "${modelText}" matches more than one brand (${options}). Pass a brand as well and try again.`,
      );
    }
    model = top.model;
    brand = top.brand;
  }

  const brandSlug = brand?.slug;
  const modelSlug = model?.slug;
  return {
    ...(brandSlug !== undefined ? { brand_slug: brandSlug } : {}),
    ...(brand !== undefined ? { brand_name: brand.name_fa } : {}),
    ...(modelSlug !== undefined ? { model_slug: modelSlug } : {}),
    ...(model !== undefined ? { model_name: model.name_fa } : {}),
    ...(brandSlug !== undefined && modelSlug !== undefined
      ? { model_value: `${brandSlug},${modelSlug}` }
      : {}),
  };
}

interface RegionOption {
  state: { slug: string; name_fa: string };
  city?: { value: string; name_fa: string };
}

function parseRegionFilters(data: unknown): RegionOption[] {
  const root = assertApiStatus(data, "Bama's city catalog");
  const options: RegionOption[] = [];
  for (const entry of asArray(root.data) ?? []) {
    const state = asObject(entry);
    if (state === undefined || asString(state.type) !== "state") {
      continue;
    }
    const stateSlug = asString(state.value);
    if (stateSlug === undefined) {
      continue;
    }
    const stateName = asString(state.title) ?? asString(state.text) ?? stateSlug;
    options.push({ state: { slug: stateSlug, name_fa: stateName } });
    for (const item of asArray(state.items) ?? []) {
      const city = asObject(item);
      if (city === undefined || asString(city.type) !== "city") {
        continue;
      }
      const value = asString(city.value);
      const title = asString(city.title) ?? asString(city.text);
      if (value === undefined || title === undefined) {
        continue;
      }
      options.push({
        state: { slug: stateSlug, name_fa: stateName },
        city: { value, name_fa: asString(city.text) ?? title },
      });
    }
  }
  return options;
}

async function loadRegionFilters(): Promise<RegionOption[]> {
  const data = await fetchJson(REGION_PATH, { vehicleCategory: "car" });
  return parseRegionFilters(data);
}

export interface ResolvedLocation {
  province?: string;
  city?: string;
}

/**
 * Resolve a city or province name/slug to Bama's search parameters. A city
 * resolves to "state,city" for the `city` parameter; a province resolves to
 * the `province` parameter.
 */
export async function resolveLocation(input: string | undefined): Promise<ResolvedLocation> {
  const value = input?.trim();
  if (value === undefined || value.length === 0) {
    return {};
  }

  if (value.includes(",")) {
    return { city: value.replace(/\s+/g, "") };
  }

  let options: RegionOption[];
  try {
    options = await loadRegionFilters();
  } catch (error: unknown) {
    if (isAsciiSlug(value)) {
      return { province: value.toLowerCase() };
    }
    throw error;
  }

  const cityMatches: Array<{ option: RegionOption; score: number }> = [];
  const stateMatches: Array<{ option: RegionOption; score: number }> = [];
  for (const option of options) {
    if (option.city !== undefined) {
      const citySlug = option.city.value.split(",").at(-1) ?? option.city.value;
      const score = Math.max(
        scoreMatch(option.city.value, value),
        scoreMatch(option.city.value.replace(",", "-"), value),
        scoreMatch(citySlug, value),
        scoreMatch(option.city.name_fa, value),
      );
      if (score > 0) {
        cityMatches.push({ option, score });
      }
    } else {
      const score = Math.max(
        scoreMatch(option.state.slug, value),
        scoreMatch(option.state.name_fa, value),
      );
      if (score > 0) {
        stateMatches.push({ option, score });
      }
    }
  }

  cityMatches.sort((a, b) => b.score - a.score);
  stateMatches.sort((a, b) => b.score - a.score);
  const bestCity = cityMatches[0];
  const bestState = stateMatches[0];
  if (bestCity !== undefined && (bestState === undefined || bestCity.score >= bestState.score)) {
    return { city: bestCity.option.city?.value };
  }
  if (bestState !== undefined) {
    return { province: bestState.option.state.slug };
  }

  throw new BamaError(
    `Unknown city "${value}". Pass an Iranian city or province name such as تهران, کرج, مشهد, tehran or alborz, or a Bama city value like "tehran,tehran".`,
  );
}

// ---------------------------------------------------------------------------
// Search
// ---------------------------------------------------------------------------

export interface SearchInput {
  brand?: string;
  model?: string;
  year_from?: number;
  year_to?: number;
  price_min?: number;
  price_max?: number;
  city?: string;
  page?: number;
}

export interface ListingSummary {
  id: string;
  title: string;
  brand: string | null;
  model: string | null;
  trim: string | null;
  year: string | null;
  year_number: number | null;
  price_toman: number | null;
  price_text: string | null;
  price_type: string | null;
  prepayment_toman: number | null;
  payment_toman: number | null;
  mileage_km: number | null;
  mileage_text: string | null;
  city: string | null;
  neighborhood: string | null;
  transmission: string | null;
  fuel: string | null;
  url: string;
  posted_at: string | null;
}

export interface SearchResult {
  source: string;
  retrieved_at: string;
  page: number;
  has_next: boolean;
  count: number;
  total_count: number | null;
  total_pages: number | null;
  listings: ListingSummary[];
  request: {
    brand: string | null;
    model: string | null;
    year_from: number | null;
    year_to: number | null;
    price_min_toman: number | null;
    price_max_toman: number | null;
    province: string | null;
    city: string | null;
    page: number;
  };
  note?: string;
}

function listingUrl(detail: JsonObject, id: string): string {
  const raw = asString(detail.url);
  if (raw !== undefined && raw.length > 0) {
    return raw.startsWith("http") ? raw : `https://bama.ir${raw.startsWith("/") ? "" : "/"}${raw}`;
  }
  return `https://bama.ir/car/detail-${id}`;
}

function amountOrNull(value: number | undefined): number | null {
  return value === undefined || value === 0 ? null : value;
}

function mapSearchAd(ad: unknown): ListingSummary | null {
  const adObject = asObject(ad);
  if (adObject === undefined || asString(adObject.type) !== "ad") {
    return null;
  }
  const detail = asObject(adObject.detail);
  if (detail === undefined) {
    return null;
  }
  const id = asString(detail.code);
  if (id === undefined || id.length === 0) {
    return null;
  }

  const title = sanitizeText(asString(detail.title) ?? "");
  const brandFa = asString(detail.brand_fa);
  const parts = title.split(/[،,]/);
  const modelFromTitle = parts.length > 1 ? parts.slice(1).join("،").trim() : undefined;

  const price = asObject(adObject.price);
  const priceText = asString(price?.price);
  const priceToman = amountOrNull(parseToman(priceText));
  const location = splitLocation(asString(detail.location));

  return {
    id,
    title,
    brand: brandFa === undefined ? null : sanitizeText(brandFa),
    model: modelFromTitle === undefined || modelFromTitle.length === 0 ? null : modelFromTitle,
    trim: asString(detail.trim) ?? null,
    year: asString(detail.year) ?? null,
    year_number: parseYear(asString(detail.year)) ?? null,
    price_toman: priceToman,
    price_text: priceText ?? null,
    price_type: asString(price?.type) ?? null,
    prepayment_toman: amountOrNull(parseToman(asString(price?.prepayment))),
    payment_toman: amountOrNull(parseToman(asString(price?.payment))),
    mileage_km: parseMileage(asString(detail.mileage)) ?? null,
    mileage_text: asString(detail.mileage) ?? null,
    city: location.city,
    neighborhood: location.neighborhood,
    transmission: asString(detail.transmission) ?? null,
    fuel: asString(detail.fuel) ?? null,
    url: listingUrl(detail, id),
    posted_at: asString(detail.time) ?? null,
  };
}

export async function searchCars(input: SearchInput): Promise<SearchResult> {
  if (input.price_min !== undefined && input.price_min < 0) {
    throw new BamaError("price_min must be 0 or more Toman.");
  }
  if (input.price_max !== undefined && input.price_max < 0) {
    throw new BamaError("price_max must be 0 or more Toman.");
  }
  if (
    input.price_min !== undefined &&
    input.price_max !== undefined &&
    input.price_min > input.price_max
  ) {
    throw new BamaError("price_min cannot be greater than price_max.");
  }
  if (input.year_from !== undefined && (input.year_from < 1300 || input.year_from > 2100)) {
    throw new BamaError("year_from must be a four-digit year such as 1399 or 2025.");
  }
  if (input.year_to !== undefined && (input.year_to < 1300 || input.year_to > 2100)) {
    throw new BamaError("year_to must be a four-digit year such as 1402 or 2026.");
  }
  if (
    input.year_from !== undefined &&
    input.year_to !== undefined &&
    input.year_from > input.year_to
  ) {
    throw new BamaError("year_from cannot be greater than year_to.");
  }

  const page = input.page ?? 1;
  if (!Number.isInteger(page) || page < 1 || page > MAX_PAGE) {
    throw new BamaError(`page must be an integer from 1 to ${MAX_PAGE}.`);
  }

  const vehicle = await resolveVehicle(input.brand, input.model);
  const location = await resolveLocation(input.city);

  const params: Record<string, string | number | undefined> = {
    pageIndex: page - 1,
    brand: vehicle.brand_slug,
    model: vehicle.model_value,
    yearFrom: input.year_from,
    yearTo: input.year_to,
    priceFrom: input.price_min,
    priceTo: input.price_max,
    province: location.province,
    city: location.city,
  };

  const data = assertApiStatus(await fetchJson(SEARCH_PATH, params), "Bama's listing search");
  const payload = asObject(data.data);
  const ads = asArray(payload?.ads) ?? [];
  const listings: ListingSummary[] = [];
  for (const ad of ads) {
    const listing = mapSearchAd(ad);
    if (listing !== null) {
      listings.push(listing);
    }
  }

  const metadata = asObject(data.metadata);
  const result: SearchResult = {
    source: SOURCE,
    retrieved_at: new Date().toISOString(),
    page,
    has_next: metadata?.has_next === true,
    count: listings.length,
    total_count: asNumber(metadata?.total_count) ?? null,
    total_pages: asNumber(metadata?.total_pages) ?? null,
    listings,
    request: {
      brand: vehicle.brand_slug ?? null,
      model: vehicle.model_value ?? null,
      year_from: input.year_from ?? null,
      year_to: input.year_to ?? null,
      price_min_toman: input.price_min ?? null,
      price_max_toman: input.price_max ?? null,
      province: location.province ?? null,
      city: location.city ?? null,
      page,
    },
  };
  if (listings.length === 0) {
    result.note =
      "No listings matched these filters. Broaden the year or price range, try a nearby city, or check the brand/model with bama_list_brands.";
  }
  return result;
}

// ---------------------------------------------------------------------------
// Single listing
// ---------------------------------------------------------------------------

export interface CarDetail {
  source: string;
  retrieved_at: string;
  id: string;
  url: string;
  title: string;
  brand: string | null;
  brand_slug: string | null;
  model: string | null;
  model_slug: string | null;
  trim: string | null;
  year: string | null;
  year_number: number | null;
  price: {
    amount_toman: number | null;
    raw: string | null;
    type: string | null;
    prepayment_toman: number | null;
    payment_toman: number | null;
  };
  mileage_km: number | null;
  mileage_text: string | null;
  color: string | null;
  body_color: string | null;
  inside_color: string | null;
  body_status: string | null;
  transmission: string | null;
  fuel: string | null;
  body_type: string | null;
  body_type_fa: string | null;
  city: string | null;
  province: string | null;
  neighborhood: string | null;
  description: string;
  specs: Record<string, string>;
  image_count: number | null;
  posted_time: string | null;
  breadcrumb: Array<{ title: string; url: string | null }>;
}

export function extractListingId(input: string): string {
  const trimmed = input.trim();
  if (trimmed.length === 0) {
    throw new BamaError(
      "A listing id or bama.ir URL is required. Example: https://bama.ir/car/detail-x6eo1s5m-jac-s5-at1500-1401",
    );
  }

  if (!/[/:]/.test(trimmed)) {
    if (!/^[A-Za-z0-9_-]{4,32}$/.test(trimmed)) {
      throw new BamaError(
        `"${trimmed}" is not a valid Bama listing id. Pass the id from a search result or the full bama.ir car URL.`,
      );
    }
    return trimmed;
  }

  const candidate = /^[a-z]+:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  let url: URL;
  try {
    url = new URL(candidate);
  } catch {
    throw new BamaError(
      `Could not parse "${trimmed}" as a URL. Pass the listing id or a bama.ir car URL.`,
    );
  }

  if (!/(^|\.)bama\.ir$/i.test(url.hostname)) {
    throw new BamaError(
      `Only bama.ir links are accepted, not "${url.hostname}". Pass a bama.ir car URL or the listing id alone.`,
    );
  }

  const pathMatch =
    url.pathname.match(/\/detail-([A-Za-z0-9]+)/) ?? url.pathname.match(/\/detail\/([A-Za-z0-9]+)/);
  const queryMatch = url.searchParams.get("code") ?? undefined;
  const id = pathMatch?.[1] ?? queryMatch;
  if (id === undefined || !/^[A-Za-z0-9_-]{4,32}$/.test(id)) {
    throw new BamaError(
      "That bama.ir URL does not contain a listing id. Expected a URL like https://bama.ir/car/detail-x6eo1s5m-jac-s5-at1500-1401.",
    );
  }
  return id;
}

function priceBlock(price: JsonObject | undefined): CarDetail["price"] {
  const raw = asString(price?.price);
  return {
    amount_toman: amountOrNull(parseToman(raw)),
    raw: raw ?? null,
    type: asString(price?.type) ?? null,
    prepayment_toman: amountOrNull(parseToman(asString(price?.prepayment))),
    payment_toman: amountOrNull(parseToman(asString(price?.payment))),
  };
}

function cleanSpecs(specs: JsonObject | undefined): Record<string, string> {
  const cleaned: Record<string, string> = {};
  if (specs === undefined) {
    return cleaned;
  }
  for (const [key, value] of Object.entries(specs)) {
    const text = asString(value);
    if (text !== undefined && text.trim().length > 0) {
      cleaned[key] = sanitizeText(text);
    }
  }
  return cleaned;
}

export async function getCar(idOrUrl: string): Promise<CarDetail> {
  const id = extractListingId(idOrUrl);
  const data = assertApiStatus(
    await fetchJson(
      `${DETAIL_PATH}/${encodeURIComponent(id)}`,
      {},
      {
        notFoundMessage:
          "Listing not found (HTTP 404). The id may be wrong or the listing may have been removed. Check the id or bama.ir URL and try again.",
      },
    ),
    "Bama's listing detail",
  );
  const payload = asObject(data.data);
  const detail = asObject(payload?.detail);
  if (detail === undefined) {
    throw new BamaError("Bama returned a listing without detail fields. Try again.");
  }

  const location = splitLocation(asString(detail.location));
  const breadcrumb: Array<{ title: string; url: string | null }> = [];
  const breadcrumbData = asObject(payload?.breadcrump);
  for (const link of asArray(breadcrumbData?.links) ?? []) {
    const item = asObject(link);
    const title = asString(item?.title);
    if (title !== undefined) {
      breadcrumb.push({ title: sanitizeText(title), url: asString(item?.url) ?? null });
    }
  }

  const brandDisplay =
    asString(detail.brand_fa) ?? breadcrumb[2]?.title ?? asString(detail.brand) ?? null;
  const modelDisplay = breadcrumb[3]?.title ?? asString(detail.model) ?? null;

  return {
    source: SOURCE,
    retrieved_at: new Date().toISOString(),
    id,
    url: listingUrl(detail, id),
    title: sanitizeText(asString(detail.title) ?? ""),
    brand: brandDisplay,
    brand_slug: asString(detail.brand) ?? null,
    model: modelDisplay,
    model_slug: asString(detail.model) ?? null,
    trim: asString(detail.trim) ?? null,
    year: asString(detail.year) ?? null,
    year_number: parseYear(asString(detail.year)) ?? null,
    price: priceBlock(asObject(payload?.price)),
    mileage_km: parseMileage(asString(detail.mileage)) ?? null,
    mileage_text: asString(detail.mileage) ?? null,
    color: asString(detail.color) ?? null,
    body_color: asString(detail.body_color) ?? null,
    inside_color: asString(detail.inside_color) ?? null,
    body_status: asString(detail.body_status) ?? null,
    transmission: asString(detail.transmission) ?? null,
    fuel: asString(detail.fuel) ?? null,
    body_type: asString(detail.body_type) ?? null,
    body_type_fa: asString(detail.body_type_fa) ?? null,
    city: location.city,
    province: asString(detail.province) ?? null,
    neighborhood: location.neighborhood,
    description: sanitizeText(asString(detail.description) ?? ""),
    specs: cleanSpecs(asObject(payload?.specs)),
    image_count: asNumber(detail.image_count) ?? null,
    posted_time: asString(detail.time) ?? null,
    breadcrumb,
  };
}

// ---------------------------------------------------------------------------
// Price
// ---------------------------------------------------------------------------

export interface PriceInput {
  brand: string;
  model: string;
  year?: number;
}

export interface PriceCatalogItem {
  trim: string | null;
  trim_fa: string | null;
  model_year: number | null;
  price_toman: number | null;
  price_provider: string | null;
  price_date: string | null;
  price_diff_toman: number | null;
  history: Array<{ price_toman: number; date: string | null }>;
}

export interface PriceStats {
  count: number;
  min_toman: number | null;
  max_toman: number | null;
  median_toman: number | null;
  average_toman: number | null;
}

export interface PriceResult {
  source: string;
  retrieved_at: string;
  brand: string;
  model: string;
  year: number | null;
  currency: "Toman";
  price_source: "price_catalog_and_listings" | "listings_only";
  catalog: {
    available: boolean;
    last_update: string | null;
    matched_year: number | null;
    items: PriceCatalogItem[];
    stats: PriceStats | null;
    note?: string;
  };
  listings: {
    stats: PriceStats | null;
    count: number;
    recent: ListingSummary[];
    note?: string;
  };
  note: string;
}

export function computeStats(values: number[]): PriceStats | null {
  const clean = values.filter((value) => Number.isFinite(value) && value > 0);
  if (clean.length === 0) {
    return null;
  }
  const sorted = [...clean].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  const median =
    sorted.length % 2 === 0
      ? ((sorted[middle - 1] ?? 0) + (sorted[middle] ?? 0)) / 2
      : (sorted[middle] ?? 0);
  const sum = sorted.reduce((total, value) => total + value, 0);
  return {
    count: sorted.length,
    min_toman: sorted[0] ?? null,
    max_toman: sorted.at(-1) ?? null,
    median_toman: Math.round(median),
    average_toman: Math.round(sum / sorted.length),
  };
}

function mapCatalogItem(item: unknown): PriceCatalogItem | null {
  const entry = asObject(item);
  const detail = asObject(entry?.detail);
  if (entry === undefined || detail === undefined) {
    return null;
  }
  const history: Array<{ price_toman: number; date: string | null }> = [];
  for (const point of (asArray(entry.history) ?? []).slice(-8)) {
    const historyItem = asObject(point);
    const price = asNumber(historyItem?.price);
    if (price !== undefined && price > 0) {
      history.push({ price_toman: price, date: asString(historyItem?.date) ?? null });
    }
  }
  const price = asNumber(detail.price);
  return {
    trim: asString(detail.trim) ?? null,
    trim_fa: asString(detail.trim_fa) ?? null,
    model_year: asNumber(detail.model_year) ?? null,
    price_toman: price !== undefined && price > 0 ? price : null,
    price_provider: asString(detail.price_provider) ?? null,
    price_date: asString(detail.price_date) ?? null,
    price_diff_toman: asNumber(detail.price_diff) ?? null,
    history,
  };
}

async function priceCatalog(
  brandSlug: string,
  modelSlug: string,
): Promise<{
  available: boolean;
  failed: boolean;
  last_update: string | null;
  items: PriceCatalogItem[];
}> {
  try {
    const data = assertApiStatus(
      await fetchJson(PRICE_PATH, { brand: brandSlug, model: modelSlug }),
      "Bama's price catalog",
    );
    const payload = asObject(data.data);
    const items: PriceCatalogItem[] = [];
    for (const item of asArray(payload?.items) ?? []) {
      const mapped = mapCatalogItem(item);
      if (mapped !== null) {
        items.push(mapped);
      }
    }
    return {
      available: items.length > 0,
      failed: false,
      last_update: asString(payload?.last_update) ?? null,
      items,
    };
  } catch {
    return { available: false, failed: true, last_update: null, items: [] };
  }
}

export async function getPrice(input: PriceInput): Promise<PriceResult> {
  if (input.year !== undefined && (input.year < 1300 || input.year > 2100)) {
    throw new BamaError("year must be a four-digit year such as 1401 or 2025.");
  }

  const vehicle = await resolveVehicle(input.brand, input.model);
  if (vehicle.brand_slug === undefined || vehicle.model_slug === undefined) {
    throw new BamaError(
      "A brand and model are required. Call bama_list_brands to find the brand and model slugs, then try again.",
    );
  }

  const catalogData = await priceCatalog(vehicle.brand_slug, vehicle.model_slug);
  const year = input.year ?? null;

  let matchedYear: number | null = null;
  let catalogItems = catalogData.items;
  if (year !== null) {
    const matches = catalogData.items.filter((item) => item.model_year === year);
    if (matches.length > 0) {
      matchedYear = year;
      catalogItems = matches;
    }
  }
  const catalogStats = computeStats(
    catalogItems.map((item) => item.price_toman).filter((value): value is number => value !== null),
  );

  const searchInput = {
    brand: input.brand,
    model: input.model,
    ...(year !== null ? { year_from: year, year_to: year } : {}),
    page: 1,
  };
  let searchResult = await searchCars(searchInput);
  let yearNote: string | undefined;
  if (searchResult.count === 0 && year !== null) {
    searchResult = await searchCars({ brand: input.brand, model: input.model, page: 1 });
    if (searchResult.count > 0) {
      yearNote =
        "No live listings matched the requested year; the listing figures below are for the model without a year filter.";
    }
  }

  const listingStats = computeStats(
    searchResult.listings
      .map((listing) => listing.price_toman)
      .filter((value): value is number => value !== null),
  );

  let note: string;
  if (catalogData.available) {
    note =
      "The catalog figures are Bama's published market/dealer prices for zero-kilometre cars. The listing figures are asking prices from current used-car ads in Toman. They are different markets and should not be compared one-to-one.";
  } else if (catalogData.failed) {
    note =
      "Bama's price catalog could not be loaded, so the range is computed from live classified listings only. Treat it as an asking-price range, not an official valuation.";
  } else {
    note =
      "Bama's price catalog has no entry for this brand and model, so the range is computed from live classified listings only. Treat it as an asking-price range, not an official valuation.";
  }
  if (year !== null && catalogData.available && matchedYear === null) {
    note +=
      " The catalog did not contain a matching model year; its range covers all years Bama lists for this model.";
  }
  if (yearNote !== undefined) {
    note += ` ${yearNote}`;
  }

  return {
    source: SOURCE,
    retrieved_at: new Date().toISOString(),
    brand: vehicle.brand_name ?? input.brand,
    model: vehicle.model_name ?? input.model,
    year,
    currency: "Toman",
    price_source: catalogData.available ? "price_catalog_and_listings" : "listings_only",
    catalog: {
      available: catalogData.available,
      last_update: catalogData.last_update,
      matched_year: matchedYear,
      items: catalogItems,
      stats: catalogStats,
      ...(catalogData.available
        ? {}
        : {
            note: catalogData.failed
              ? "The price catalogue request failed; no catalogue data is available."
              : "No catalog entry was returned for this brand and model.",
          }),
    },
    listings: {
      stats: listingStats,
      count: searchResult.count,
      recent: searchResult.listings.slice(0, 10),
      ...(listingStats === null
        ? { note: "None of the current listings had a numeric asking price." }
        : {}),
    },
    note,
  };
}

// ---------------------------------------------------------------------------
// Brands
// ---------------------------------------------------------------------------

export interface BrandListResult {
  source: string;
  retrieved_at: string;
  note: string;
  count: number;
  brands: Array<{
    slug: string;
    name_fa: string;
    model_count: number;
    models?: Array<{ slug: string; name_fa: string; value: string }>;
  }>;
}

export async function listBrands(brandInput?: string): Promise<BrandListResult> {
  let brands: VehicleBrand[];
  try {
    brands = await loadVehicleFilters();
  } catch (error: unknown) {
    if (error instanceof BamaError) {
      throw new BamaError(
        "Bama's public brand catalog could not be loaded. Try again in a moment; if it keeps failing, the endpoint may have changed.",
      );
    }
    throw error;
  }

  const query = brandInput?.trim();
  if (query !== undefined && query.length > 0) {
    let best: { brand: VehicleBrand; score: number } | undefined;
    for (const candidate of brands) {
      const score = Math.max(
        scoreMatch(candidate.slug, query),
        scoreMatch(candidate.name_fa, query),
        scoreMatch(candidate.keywords, query),
      );
      if (score > 0 && (best === undefined || score > best.score)) {
        best = { brand: candidate, score };
      }
    }
    if (best === undefined) {
      throw new BamaError(
        `Unknown brand "${query}". Call bama_list_brands without a brand to see the supported brands.`,
      );
    }
    return {
      source: SOURCE,
      retrieved_at: new Date().toISOString(),
      note: "Models are verified from Bama's public vehicle filter. Use the model slug or value with bama_search_cars and bama_get_price.",
      count: best.brand.models.length,
      brands: [
        {
          slug: best.brand.slug,
          name_fa: best.brand.name_fa,
          model_count: best.brand.models.length,
          models: best.brand.models.map((model) => ({
            slug: model.slug,
            name_fa: model.name_fa,
            value: model.value,
          })),
        },
      ],
    };
  }

  return {
    source: SOURCE,
    retrieved_at: new Date().toISOString(),
    note: "Brands are verified from Bama's public vehicle filter. Pass a brand to bama_list_brands to get its models.",
    count: brands.length,
    brands: brands.map((brand) => ({
      slug: brand.slug,
      name_fa: brand.name_fa,
      model_count: brand.models.length,
    })),
  };
}
