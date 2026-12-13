const USER_AGENT = "diyar-mcp/jobs (+https://github.com/Kia-Karami/Diyar)";
export const CACHE_TTL_MS = 60_000;
const MAX_RETRIES = 2;
const RETRY_BASE_MS = 400;
const TIMEOUT_MS = 15_000;
const MAX_QUERY_LENGTH = 200;
const MAX_LOCATION_LENGTH = 100;
const MAX_PAGE = 50;

const JOBVISION_API = "https://candidateapi.jobvision.ir/api/v1";
const JOBVISION_WEB = "https://jobvision.ir";
const JOBINJA_WEB = "https://jobinja.ir";

export const JOBVISION_SOURCE = "jobvision";
export const JOBINJA_SOURCE = "jobinja";

export const JOBVISION_SEARCH_ENDPOINT = `${JOBVISION_API}/JobPost/List`;
export const JOBVISION_DETAIL_ENDPOINT = `${JOBVISION_API}/JobPost/Detail`;
export const JOBVISION_CITIES_ENDPOINT = `${JOBVISION_API}/Basedata/GetListOfCitiesSortByUsedCount`;
export const JOBVISION_FILTERS_ENDPOINT = `${JOBVISION_API}/JobPost/GetAllSearchFilters`;
export const JOBINJA_SEARCH_ENDPOINT = `${JOBINJA_WEB}/jobs`;
export const JOBINJA_PROVINCES_ENDPOINT = `${JOBINJA_WEB}/api/v10/region/province`;
export const JOBINJA_CATEGORIES_ENDPOINT = `${JOBINJA_WEB}/api/v10/job/categories`;

export type JobSource = typeof JOBVISION_SOURCE | typeof JOBINJA_SOURCE;

export class JobsError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "JobsError";
  }
}

type JsonObject = Record<string, unknown>;

interface CacheEntry {
  expiresAt: number;
  text: string;
}

const cache = new Map<string, CacheEntry>();

/** Exposed for tests; not part of the tool surface. */
export function clearCache(): void {
  cache.clear();
}

function cacheGet(key: string): string | undefined {
  const entry = cache.get(key);
  if (entry === undefined) {
    return undefined;
  }
  if (Date.now() >= entry.expiresAt) {
    cache.delete(key);
    return undefined;
  }
  return entry.text;
}

function cacheSet(key: string, text: string): void {
  if (cache.size >= 100) {
    const oldest = cache.keys().next().value;
    if (oldest !== undefined) {
      cache.delete(oldest);
    }
  }
  cache.set(key, { expiresAt: Date.now() + CACHE_TTL_MS, text });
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

function firstString(...values: unknown[]): string | undefined {
  for (const value of values) {
    const text = asString(value)?.trim();
    if (text !== undefined && text.length > 0) {
      return text;
    }
  }
  return undefined;
}

function firstNumber(...values: unknown[]): number | undefined {
  for (const value of values) {
    const number = asNumber(value);
    if (number !== undefined) {
      return number;
    }
  }
  return undefined;
}

function hasPersianLetters(text: string): boolean {
  return /[؀-ۿ]/.test(text);
}

/** Normalize Persian/Arabic characters and spacing for lenient comparisons. */
function normalizePersian(text: string): string {
  return text
    .replace(/[يى]/g, "ی")
    .replace(/ك/g, "ک")
    .replace(/‌/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function validateSearchOptions(options: SearchOptions): {
  query: string;
  page: number;
  city?: string;
} {
  const query = options.query.trim();
  if (query.length === 0) {
    throw new JobsError(
      'The search query is empty. Pass keywords such as "backend developer" or "برنامه‌نویس".',
    );
  }
  if (query.length > MAX_QUERY_LENGTH) {
    throw new JobsError(
      `The search query is too long (${query.length} characters; maximum ${MAX_QUERY_LENGTH}). Shorten it and try again.`,
    );
  }

  const page = options.page ?? 1;
  if (!Number.isInteger(page) || page < 1 || page > MAX_PAGE) {
    throw new JobsError(`Page must be a whole number between 1 and ${MAX_PAGE}.`);
  }

  const city = options.city?.trim();
  if (city !== undefined && city.length > MAX_LOCATION_LENGTH) {
    throw new JobsError(
      `The location filter is too long (maximum ${MAX_LOCATION_LENGTH} characters). Use a city or province name.`,
    );
  }

  return {
    query,
    page,
    city: city === undefined || city.length === 0 ? undefined : city,
  };
}

function validateSource(source: JobSource): void {
  if (source !== JOBVISION_SOURCE && source !== JOBINJA_SOURCE) {
    throw new JobsError(`Unknown job source "${String(source)}". Use "jobvision" or "jobinja".`);
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function retryDelay(response: Response, attempt: number): number {
  const retryAfter = Number(response.headers.get("retry-after"));
  if (Number.isFinite(retryAfter) && retryAfter > 0) {
    return Math.min(retryAfter * 1000, 5_000);
  }
  return RETRY_BASE_MS * 2 ** attempt;
}

async function readErrorDetail(response: Response): Promise<string | undefined> {
  try {
    const text = await response.text();
    try {
      const parsed = asObject(JSON.parse(text) as unknown);
      const message = firstString(parsed?.message, parsed?.title);
      if (message !== undefined) {
        return message.slice(0, 240);
      }
    } catch {
      // Not JSON; fall through to the short text form.
    }
    const compact = text.replace(/\s+/g, " ").trim();
    return compact.length > 0 ? compact.slice(0, 240) : undefined;
  } catch {
    return undefined;
  }
}

interface FetchTextOptions {
  cacheKey: string;
  accept: string;
  notFoundMessage?: string;
  malformedMessage?: string;
}

async function fetchText(
  url: string,
  init: RequestInit,
  options: FetchTextOptions,
): Promise<string> {
  const cached = cacheGet(options.cacheKey);
  if (cached !== undefined) {
    return cached;
  }

  for (let attempt = 0; attempt <= MAX_RETRIES; attempt += 1) {
    let response: Response;
    try {
      const headers = new Headers(init.headers);
      headers.set("Accept", options.accept);
      headers.set("User-Agent", USER_AGENT);
      response = await fetch(url, {
        ...init,
        headers,
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch (error: unknown) {
      const timedOut = error instanceof Error && error.name === "TimeoutError";
      throw new JobsError(
        timedOut
          ? `The request to ${new URL(url).host} timed out after 15 seconds. Check your connection and try again.`
          : `Could not reach ${new URL(url).host}. Check your internet connection and try again.`,
      );
    }

    if (response.status === 429 || response.status >= 500) {
      if (attempt < MAX_RETRIES) {
        const delay = retryDelay(response, attempt);
        // Release the failed response body before retrying.
        await response.body?.cancel().catch(() => undefined);
        await sleep(delay);
        continue;
      }
      const host = new URL(url).host;
      const what =
        response.status === 429
          ? `${host} is rate-limiting requests (HTTP 429) after 3 attempts. Wait a minute and try again.`
          : `${host} returned a server error (HTTP ${response.status}) after 3 attempts. Try again later.`;
      throw new JobsError(what);
    }

    if (response.status === 404 && options.notFoundMessage !== undefined) {
      throw new JobsError(options.notFoundMessage);
    }

    if (!response.ok) {
      const detail = await readErrorDetail(response);
      const suffix = detail === undefined ? "" : `: ${detail}`;
      const host = new URL(url).host;
      const hint =
        response.status === 403
          ? " The site may be blocking automated requests; do not retry aggressively."
          : " Try again later, or check the input and try again.";
      throw new JobsError(`${host} returned HTTP ${response.status}${suffix}.${hint}`);
    }

    let text: string;
    try {
      text = await response.text();
    } catch {
      throw new JobsError(
        `The response from ${new URL(url).host} was cut off while reading it. Try again.`,
      );
    }

    if (text.trim().length === 0 && options.malformedMessage !== undefined) {
      throw new JobsError(options.malformedMessage);
    }

    cacheSet(options.cacheKey, text);
    return text;
  }

  throw new JobsError("The request failed after retries. Try again later.");
}

async function fetchJson(
  url: string,
  init: RequestInit,
  options: Omit<FetchTextOptions, "accept">,
): Promise<unknown> {
  const text = await fetchText(url, init, {
    ...options,
    accept: "application/json",
    malformedMessage:
      options.malformedMessage ??
      `${new URL(url).host} returned an empty response. The public endpoint may have changed; try again later.`,
  });

  try {
    return JSON.parse(text) as unknown;
  } catch {
    throw new JobsError(
      `${new URL(url).host} returned malformed JSON. The public endpoint may have changed; try again later.`,
    );
  }
}

// ---------------------------------------------------------------------------
// Shared text and HTML helpers
// ---------------------------------------------------------------------------

const NAMED_ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  zwnj: "‌",
  zwj: "‍",
  hellip: "…",
  mdash: "—",
  ndash: "–",
  laquo: "«",
  raquo: "»",
  copy: "©",
  reg: "®",
};

export function decodeHtml(text: string): string {
  return text.replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (match, code: string) => {
    if (code.startsWith("#")) {
      const hex = code[1]?.toLowerCase() === "x";
      const value = Number.parseInt(code.slice(hex ? 2 : 1), hex ? 16 : 10);
      return Number.isFinite(value) ? String.fromCodePoint(value) : match;
    }
    return NAMED_ENTITIES[code.toLowerCase()] ?? match;
  });
}

function collapseSpaces(text: string): string {
  return text
    .replace(/[ \t\f\v]+/g, " ")
    .replace(/\s*\n\s*/g, "\n")
    .trim();
}

export function htmlToText(html: string): string {
  const withBreaks = html
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|li|ul|ol|h[1-6]|tr|section|article)>/gi, "\n")
    .replace(/<li[^>]*>/gi, "\n• ");
  const withoutTags = withBreaks.replace(/<[^>]*>/g, " ");
  return collapseSpaces(decodeHtml(withoutTags));
}

function stripTags(html: string): string {
  return collapseSpaces(decodeHtml(html.replace(/<[^>]*>/g, " ")));
}

function slugify(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
}

function normalizeWebUrl(raw: string, base: string): string {
  const decoded = decodeHtml(raw).trim();
  try {
    const url = new URL(decoded, base);
    url.search = "";
    url.hash = "";
    return url.toString();
  } catch {
    return decoded.split(/[?#]/)[0] ?? decoded;
  }
}

function extractJsonLdJobPosting(html: string): JsonObject | undefined {
  const scriptPattern =
    /<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  for (const match of html.matchAll(scriptPattern)) {
    const raw = match[1];
    if (raw === undefined) {
      continue;
    }
    let parsed: unknown;
    try {
      parsed = JSON.parse(raw) as unknown;
    } catch {
      continue;
    }
    const candidates = Array.isArray(parsed) ? parsed : [parsed];
    for (const candidate of candidates) {
      const object = asObject(candidate);
      if (object === undefined) {
        continue;
      }
      const type = object["@type"];
      const types = Array.isArray(type) ? type : [type];
      if (types.some((item) => item === "JobPosting")) {
        return object;
      }
    }
  }
  return undefined;
}

// ---------------------------------------------------------------------------
// Shared output shapes
// ---------------------------------------------------------------------------

export interface LocationSummary {
  country?: string;
  province?: string;
  city?: string;
  region?: string;
  province_slug?: string;
  city_slug?: string;
  text: string;
}

export interface SalarySummary {
  label?: string;
  min?: number;
  max?: number;
  currency?: string;
  unit?: string;
}

export interface JobSummary {
  id: string;
  title: string;
  company: string | null;
  company_url?: string;
  location: LocationSummary | null;
  salary: SalarySummary | null;
  work_type?: string;
  seniority?: string;
  categories: string[];
  is_remote?: boolean;
  is_internship?: boolean;
  is_urgent?: boolean;
  published_at?: string;
  expires_at?: string;
  posted_text?: string;
  contract?: string;
  meta?: string[];
  url: string;
}

export interface SearchResult {
  source: JobSource;
  source_url: string;
  retrieved_at: string;
  query: string;
  city: { input: string; resolved: string; kind: "city" | "province" } | null;
  page: number;
  total_count?: number;
  notice?: string;
  jobs: JobSummary[];
}

export interface JobDetail extends JobSummary {
  description: string;
  numeric_id?: string;
  company_description?: string;
  company_logo?: string;
  employment_type?: string;
  gender?: string;
  industry?: string;
  experience_years?: number;
  work_days?: string;
  is_expired?: boolean;
  academic_requirements?: string[];
  software_requirements?: Array<{ name: string; level?: string }>;
  language_requirements?: Array<{ language: string; level?: string }>;
  skills?: string[];
  benefits?: string[];
  applicant_location?: string;
  date_posted?: string;
}

export interface JobDetailResult {
  source: JobSource;
  source_url: string;
  retrieved_at: string;
  job: JobDetail;
}

export interface Category {
  id: string;
  slug?: string;
  name: string;
  name_en?: string;
}

export interface CategoriesResult {
  source: JobSource;
  source_url: string;
  retrieved_at: string;
  categories: Category[];
}

export interface SearchOptions {
  query: string;
  city?: string;
  page?: number;
}

// ---------------------------------------------------------------------------
// Jobvision
// ---------------------------------------------------------------------------

interface JobvisionLocation {
  slug: string;
  label: string;
  kind: "city" | "province";
  province?: string;
}

function jobvisionLocationFromObject(value: unknown): LocationSummary | null {
  const object = asObject(value);
  if (object === undefined) {
    return null;
  }
  const country = firstString(asObject(object["country"])?.["titleFa"]);
  const provinceObject = asObject(object["province"]);
  const cityObject = asObject(object["city"]);
  const province = firstString(provinceObject?.["titleFa"]);
  const city = firstString(cityObject?.["titleFa"]);
  const region = firstString(asObject(object["region"])?.["titleFa"]);
  const provinceEn = firstString(provinceObject?.["titleEn"]);
  const cityEn = firstString(cityObject?.["titleEn"]);
  const provinceSlug =
    firstString(provinceObject?.["urlTitle"]) ??
    (provinceEn === undefined ? undefined : slugify(provinceEn));
  const citySlug =
    firstString(cityObject?.["urlTitle"]) ?? (cityEn === undefined ? undefined : slugify(cityEn));
  const text = [province, city, region].filter((part) => part !== undefined).join("، ");
  if (text.length === 0 && country === undefined) {
    return null;
  }
  return {
    country,
    province,
    city,
    region,
    province_slug: provinceSlug,
    city_slug: citySlug,
    text: text.length > 0 ? text : (country ?? ""),
  };
}

function jobvisionSalary(value: unknown): SalarySummary | null {
  const object = asObject(value);
  if (object === undefined) {
    return null;
  }
  const label = firstString(object["titleFa"], object["title"], object["titleEn"]);
  const min = asNumber(object["min"]);
  const max = asNumber(object["max"]);
  if (label === undefined && min === undefined && max === undefined) {
    return null;
  }
  return { label, min, max, currency: "IRT", unit: "month" };
}

function jobvisionCompany(value: unknown): {
  name: string | null;
  url?: string;
} {
  const object = asObject(value);
  if (object === undefined) {
    return { name: null };
  }
  // Search results use nameFa/nameEn; detail responses use a name object.
  const nameObject = asObject(object["name"]);
  const name = firstString(
    object["nameFa"],
    object["nameEn"],
    nameObject?.["titleFa"],
    nameObject?.["titleEn"],
  );
  const pageUrl = firstString(object["pageUrl"], object["companyLink"]);
  return {
    name: name ?? null,
    url: pageUrl === undefined ? undefined : normalizeWebUrl(pageUrl, JOBVISION_WEB),
  };
}

function jobvisionFlag(
  object: JsonObject,
  properties: JsonObject,
  key: string,
): boolean | undefined {
  const direct = object[key];
  if (typeof direct === "boolean") {
    return direct;
  }
  const nested = properties[key];
  return typeof nested === "boolean" ? nested : undefined;
}

function jobvisionCategoryNames(value: unknown): string[] {
  return (asArray(value) ?? [])
    .map((item) => firstString(asObject(item)?.["titleFa"], asObject(item)?.["title"]))
    .filter((item): item is string => item !== undefined);
}

function normalizeJobvisionSummary(value: unknown): JobSummary {
  const object = asObject(value) ?? {};
  const id = asNumber(object["id"]);
  const properties = asObject(object["properties"]) ?? {};
  const company = jobvisionCompany(object["company"]);
  const activation = asObject(object["activationTime"]);
  const expiry = asObject(object["expireTime"]);
  return {
    id: id === undefined ? "" : String(id),
    title: firstString(object["title"]) ?? "(untitled)",
    company: company.name,
    company_url: company.url,
    location: jobvisionLocationFromObject(object["location"]),
    salary: jobvisionSalary(object["salary"]),
    work_type: firstString(asObject(object["workType"])?.["titleFa"]),
    seniority: firstString(asObject(object["seniorityLevel"])?.["titleFa"]),
    categories: jobvisionCategoryNames(object["jobCategories"]),
    is_remote: jobvisionFlag(object, properties, "isRemote"),
    is_internship: jobvisionFlag(object, properties, "isInternship"),
    is_urgent: jobvisionFlag(object, properties, "isUrgent"),
    published_at: firstString(activation?.["date"]),
    expires_at: firstString(expiry?.["date"]),
    url: id === undefined ? "" : `${JOBVISION_WEB}/jobs/${id}`,
  };
}

async function fetchJobvisionCities(): Promise<unknown[]> {
  const url = JOBVISION_CITIES_ENDPOINT;
  const body = await fetchJson(
    url,
    { method: "GET" },
    {
      cacheKey: url,
      notFoundMessage:
        "Jobvision city data was not found (HTTP 404). Try again without a city filter.",
    },
  );
  const root = asObject(body);
  if (root !== undefined && root["isSuccess"] === false) {
    throw new JobsError(
      `Jobvision city data is unavailable: ${firstString(root["message"]) ?? "unknown error"}. Try again without a city filter.`,
    );
  }
  const data = asArray(root?.["data"]) ?? asArray(body);
  if (data === undefined) {
    throw new JobsError(
      "Jobvision returned an unexpected city list. Try again without a city filter.",
    );
  }
  return data;
}

function jobvisionSlugMatches(
  titles: Array<string | undefined>,
  slug: string | undefined,
  id: number | undefined,
  input: string,
  normalized: string,
): boolean {
  const titleMatches = titles.some(
    (title) => title !== undefined && (title === input || title.toLowerCase() === normalized),
  );
  return (
    titleMatches ||
    (slug !== undefined && slug === normalized) ||
    (id !== undefined && String(id) === input)
  );
}

async function resolveJobvisionLocation(city: string): Promise<JobvisionLocation> {
  const input = city.trim();
  const normalized = input.toLowerCase();
  const cities = await fetchJobvisionCities();

  for (const item of cities) {
    const object = asObject(item);
    if (object === undefined) {
      continue;
    }
    const titleFa = asString(object["titleFa"]);
    const titleEn = asString(object["titleEn"]);
    const id = asNumber(object["id"]);
    const slug =
      firstString(object["urlTitle"]) ?? (titleEn === undefined ? undefined : slugify(titleEn));
    if (jobvisionSlugMatches([titleFa, titleEn], slug, id, input, normalized)) {
      if (slug === undefined) {
        continue;
      }
      return {
        slug,
        label: titleFa ?? titleEn ?? input,
        kind: "city",
        province: firstString(asObject(object["state"])?.["titleFa"]),
      };
    }
  }

  for (const item of cities) {
    const object = asObject(item);
    const state = asObject(object?.["state"]);
    if (state === undefined) {
      continue;
    }
    const titleFa = asString(state["titleFa"]);
    const titleEn = asString(state["titleEn"]);
    const id = asNumber(state["id"]);
    const explicitSlug = firstString(state["urlTitle"]);
    const slug =
      explicitSlug ?? (titleEn === undefined ? undefined : `all-cities-of-${slugify(titleEn)}`);
    if (jobvisionSlugMatches([titleFa, titleEn], slug, id, input, normalized)) {
      if (slug === undefined) {
        continue;
      }
      return {
        slug,
        label: titleFa ?? titleEn ?? input,
        kind: "province",
      };
    }
  }

  if (/^all-cities-of-[a-z0-9-]+$/.test(normalized)) {
    return { slug: normalized, label: input, kind: "province" };
  }
  if (/^[a-z0-9-]+$/.test(normalized)) {
    return { slug: normalized, label: input, kind: "city" };
  }

  throw new JobsError(
    `Could not resolve Jobvision city "${input}". Pass a Persian city name (for example "تهران") or the English slug used by jobvision.ir (for example "tehran").`,
  );
}

function verifyJobvisionLocation(jobs: JobSummary[], location: JobvisionLocation): void {
  const first = jobs[0];
  if (first === undefined || first.location === null) {
    return;
  }
  if (location.kind === "province") {
    const provinceSlug = location.slug.replace(/^all-cities-of-/, "");
    const matchesProvince =
      first.location.province === location.label ||
      first.location.province_slug === location.slug ||
      first.location.province_slug === provinceSlug;
    if (!matchesProvince) {
      throw new JobsError(
        `Jobvision ignored the province filter "${location.label}". Try the English province slug (for example "khorasan-razavi") or a city name.`,
      );
    }
    return;
  }
  const matchesCity = first.location.city === location.label;
  const matchesSlug = first.location.city_slug === location.slug;
  if (!matchesCity && !matchesSlug) {
    throw new JobsError(
      `Jobvision did not apply the city filter "${location.label}" (the first result is in "${first.location.text}"). Pass the English city slug used by jobvision.ir, for example "tehran" or "mashhad".`,
    );
  }
}

export async function searchJobvision(options: SearchOptions): Promise<SearchResult> {
  const { query, page, city: cityInput } = validateSearchOptions(options);
  const city = cityInput === undefined ? null : await resolveJobvisionLocation(cityInput);

  const url = JOBVISION_SEARCH_ENDPOINT;
  const body: Record<string, unknown> = {
    keyword: query,
    requestedPage: page,
  };
  if (city !== null) {
    body["locationWrapper"] = city.slug;
  }
  const bodyText = JSON.stringify(body);
  const raw = await fetchJson(
    url,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: bodyText,
    },
    {
      cacheKey: `POST ${url} ${bodyText}`,
      malformedMessage:
        "Jobvision returned an empty response. The public search endpoint may have changed; try again later.",
    },
  );

  const root = asObject(raw);
  if (root !== undefined && root["isSuccess"] === false) {
    throw new JobsError(
      `Jobvision rejected the search: ${firstString(root["message"]) ?? "unknown error"}. Check the query and city, then try again.`,
    );
  }

  const data = asObject(root?.["data"]);
  const posts = asArray(data?.["jobPosts"]);
  if (data === undefined || posts === undefined) {
    throw new JobsError(
      "Jobvision returned an unexpected search response. The public endpoint may have changed; try again later.",
    );
  }

  const jobs = posts.map((item) => normalizeJobvisionSummary(item));
  if (city !== null) {
    verifyJobvisionLocation(jobs, city);
  }

  return {
    source: JOBVISION_SOURCE,
    source_url: `${JOBVISION_WEB}/jobs?keyword=${encodeURIComponent(query)}`,
    retrieved_at: new Date().toISOString(),
    query,
    city:
      city === null
        ? null
        : { input: cityInput ?? city.label, resolved: city.label, kind: city.kind },
    page,
    total_count: asNumber(data["jobPostCount"]),
    jobs,
  };
}

function jobvisionRequirements(value: unknown): string[] {
  return (asArray(value) ?? [])
    .map((item) => {
      const object = asObject(item);
      if (object === undefined) {
        return undefined;
      }
      const field = firstString(
        asObject(object["academicField"])?.["titleFa"],
        asObject(object["academicField"])?.["titleEn"],
      );
      const degree = firstString(
        asObject(object["degreeLevel"])?.["titleFa"],
        asObject(object["degreeLevel"])?.["titleEn"],
      );
      if (field === undefined && degree === undefined) {
        return undefined;
      }
      return [field, degree].filter((part) => part !== undefined).join(" — ");
    })
    .filter((item): item is string => item !== undefined);
}

function jobvisionSoftwareRequirements(value: unknown): Array<{ name: string; level?: string }> {
  const requirements: Array<{ name: string; level?: string }> = [];
  for (const item of asArray(value) ?? []) {
    const object = asObject(item);
    const name = firstString(
      asObject(object?.["software"])?.["titleFa"],
      asObject(object?.["software"])?.["titleEn"],
    );
    if (name === undefined) {
      continue;
    }
    const level = firstString(asObject(object?.["skill"])?.["titleFa"]);
    requirements.push(level === undefined ? { name } : { name, level });
  }
  return requirements;
}

function jobvisionLanguageRequirements(
  value: unknown,
): Array<{ language: string; level?: string }> {
  const requirements: Array<{ language: string; level?: string }> = [];
  for (const item of asArray(value) ?? []) {
    const object = asObject(item);
    const language = firstString(
      asObject(object?.["language"])?.["titleFa"],
      asObject(object?.["language"])?.["titleEn"],
    );
    if (language === undefined) {
      continue;
    }
    const level = firstString(asObject(object?.["skill"])?.["titleFa"]);
    requirements.push(level === undefined ? { language } : { language, level });
  }
  return requirements;
}

export async function getJobvisionJob(idOrUrl: string): Promise<JobDetailResult> {
  const input = idOrUrl.trim();
  let id: string | undefined;
  if (/^https?:\/\//i.test(input)) {
    try {
      const url = new URL(input);
      id =
        url.pathname.match(/\/jobs\/(\d+)/)?.[1] ?? url.searchParams.get("jobPostId") ?? undefined;
    } catch {
      id = undefined;
    }
  } else if (/^\d+$/.test(input)) {
    id = input;
  }
  if (id === undefined) {
    throw new JobsError(
      `"${idOrUrl}" is not a Jobvision job id or URL. Pass the numeric id (for example "1641065") or a URL such as https://jobvision.ir/jobs/1641065.`,
    );
  }

  const url = `${JOBVISION_DETAIL_ENDPOINT}?jobPostId=${encodeURIComponent(id)}`;
  const raw = await fetchJson(
    url,
    { method: "GET" },
    {
      cacheKey: url,
      notFoundMessage: `Jobvision job ${id} was not found (HTTP 404). Check the id or open the job URL and try again.`,
    },
  );

  const root = asObject(raw);
  if (root !== undefined && root["isSuccess"] === false) {
    throw new JobsError(
      `Jobvision rejected the job request: ${firstString(root["message"]) ?? "unknown error"}. Check the id and try again.`,
    );
  }
  const data = asObject(root?.["data"]);
  if (data === undefined || asNumber(data["id"]) === undefined) {
    throw new JobsError(
      "Jobvision returned an unexpected job response. The public endpoint may have changed; try again later.",
    );
  }

  const summary = normalizeJobvisionSummary(data);
  const companyObject = asObject(data["company"]);
  const description = firstString(data["description"]);
  const companyDescription = firstString(asObject(companyObject?.["description"])?.["titleFa"]);
  const companyLogo = firstString(companyObject?.["logoUrl"]);

  const detail: JobDetail = {
    ...summary,
    description: description === undefined ? "" : htmlToText(description),
    numeric_id: String(asNumber(data["id"]) ?? id),
    company_description: companyDescription,
    company_logo: companyLogo,
    gender: firstString(asObject(data["gender"])?.["titleFa"]),
    industry: firstString(asObject(data["industry"])?.["titleFa"]),
    experience_years: firstNumber(
      data["requiredRelatedExperienceYears"],
      asObject(data["properties"])?.["requiredRelatedExperienceYears"],
    ),
    work_days: firstString(data["workDays"]),
    is_expired: typeof data["isExpired"] === "boolean" ? data["isExpired"] : undefined,
    academic_requirements: jobvisionRequirements(data["academicRequirements"]),
    software_requirements: jobvisionSoftwareRequirements(data["softwareRequirements"]),
    language_requirements: jobvisionLanguageRequirements(data["languageRequirements"]),
    skills: (asArray(data["skills"]) ?? [])
      .map((item) => firstString(asObject(item)?.["titleFa"], asObject(item)?.["title"]))
      .filter((item): item is string => item !== undefined),
    benefits: (asArray(data["benefits"]) ?? [])
      .map((item) => firstString(asObject(item)?.["titleFa"], asObject(item)?.["title"]))
      .filter((item): item is string => item !== undefined),
  };

  return {
    source: JOBVISION_SOURCE,
    source_url: `${JOBVISION_WEB}/jobs/${id}`,
    retrieved_at: new Date().toISOString(),
    job: detail,
  };
}

export async function listJobvisionCategories(): Promise<CategoriesResult> {
  const url = JOBVISION_FILTERS_ENDPOINT;
  const raw = await fetchJson(
    url,
    { method: "GET" },
    {
      cacheKey: url,
      malformedMessage:
        "Jobvision returned an empty filter list. The public endpoint may have changed; try again later.",
    },
  );
  const root = asObject(raw);
  if (root !== undefined && root["isSuccess"] === false) {
    throw new JobsError(
      `Jobvision rejected the category request: ${firstString(root["message"]) ?? "unknown error"}. Try again later.`,
    );
  }
  const categories = asArray(asObject(root?.["data"])?.["jobCategories"]);
  if (categories === undefined) {
    throw new JobsError(
      "Jobvision returned an unexpected category list. The public endpoint may have changed; try again later.",
    );
  }

  const mapped: Category[] = [];
  for (const item of categories) {
    const object = asObject(item);
    if (object === undefined) {
      continue;
    }
    const name = firstString(object["titleFa"], object["title"], object["titleEn"]);
    const id = String(asNumber(object["id"]) ?? "");
    if (name === undefined || id.length === 0) {
      continue;
    }
    const slug = firstString(object["urlTitle"]);
    const nameEn = firstString(object["titleEn"]);
    mapped.push({
      id,
      name,
      ...(slug === undefined ? {} : { slug }),
      ...(nameEn === undefined ? {} : { name_en: nameEn }),
    });
  }

  return {
    source: JOBVISION_SOURCE,
    source_url: `${JOBVISION_WEB}/jobs`,
    retrieved_at: new Date().toISOString(),
    categories: mapped,
  };
}

// ---------------------------------------------------------------------------
// Jobinja
// ---------------------------------------------------------------------------

interface JobinjaProvince {
  id: number;
  name: string;
  english_name: string;
  slug: string;
}

function normalizeJobinjaProvince(value: unknown): JobinjaProvince | undefined {
  const object = asObject(value);
  if (object === undefined) {
    return undefined;
  }
  const id = asNumber(object["id"]);
  const name = firstString(object["name"]);
  if (id === undefined || name === undefined) {
    return undefined;
  }
  return {
    id,
    name,
    english_name: firstString(object["english_name"]) ?? "",
    slug: firstString(object["slug"]) ?? "",
  };
}

async function fetchJobinjaProvinces(): Promise<JobinjaProvince[]> {
  const url = JOBINJA_PROVINCES_ENDPOINT;
  const raw = await fetchJson(
    url,
    { method: "GET" },
    {
      cacheKey: url,
      notFoundMessage:
        "Jobinja province data was not found (HTTP 404). Try again without a city filter.",
    },
  );
  const root = asObject(raw);
  const data = asArray(root?.["data"]) ?? asArray(raw);
  if (data === undefined) {
    throw new JobsError(
      "Jobinja returned an unexpected province list. Try again without a city filter.",
    );
  }
  return data
    .map((item) => normalizeJobinjaProvince(item))
    .filter((item): item is JobinjaProvince => item !== undefined);
}

interface JobinjaLocation {
  value: string;
  label: string;
  kind: "city" | "province";
}

async function resolveJobinjaLocation(city: string): Promise<JobinjaLocation> {
  const input = city.trim();
  const normalized = normalizePersian(input).toLowerCase();

  let provinces: JobinjaProvince[] | undefined;
  try {
    provinces = await fetchJobinjaProvinces();
  } catch (error: unknown) {
    // Persian city names can be passed through even if the province list is down.
    if (!hasPersianLetters(input)) {
      throw error;
    }
  }

  const match = provinces?.find(
    (province) =>
      normalizePersian(province.name).toLowerCase() === normalized ||
      province.english_name.trim().toLowerCase() === normalized ||
      normalizePersian(province.slug).toLowerCase() === normalized ||
      String(province.id) === input,
  );
  if (match !== undefined) {
    return { value: match.name, label: match.name, kind: "province" };
  }

  // Jobinja accepts city names in its public location filter, not only provinces.
  if (hasPersianLetters(input)) {
    return { value: input, label: input, kind: "city" };
  }

  throw new JobsError(
    `Could not resolve Jobinja location "${input}". Jobinja expects a Persian city or province name such as "تهران" or "مشهد", or an English province name such as "Tehran".`,
  );
}

function jobinjaCards(html: string): string[] {
  const marker = /<li class="[^"]*c-jobListView__item[^"]*"/g;
  const starts: number[] = [];
  for (const match of html.matchAll(marker)) {
    if (match.index !== undefined) {
      starts.push(match.index);
    }
  }
  return starts.map((start, index) => {
    const next = starts[index + 1];
    if (next !== undefined) {
      return html.slice(start, next);
    }
    const listEnd = html.indexOf("</ul>", start);
    return html.slice(start, listEnd === -1 ? undefined : listEnd);
  });
}

function firstMatch(text: string, pattern: RegExp): string | undefined {
  const match = pattern.exec(text);
  return match?.[1];
}

function normalizeJobinjaCard(card: string): JobSummary | undefined {
  const href = firstMatch(card, /class="c-jobListView__titleLink"[^>]*href="([^"]+)"/i);
  const titleHtml = firstMatch(card, /class="c-jobListView__titleLink"[^>]*>([\s\S]*?)<\/a\s*>/i);
  if (href === undefined || titleHtml === undefined) {
    return undefined;
  }

  const url = normalizeWebUrl(href, JOBINJA_WEB);
  const shortId = (() => {
    try {
      return new URL(url).pathname.match(/\/companies\/[^/]+\/jobs\/([^/]+)/)?.[1];
    } catch {
      return undefined;
    }
  })();
  if (shortId === undefined) {
    return undefined;
  }

  const metaMatches = [
    ...card.matchAll(/<li class="c-jobListView__metaItem">([\s\S]*?)<\/li\s*>/gi),
  ];
  const metas = metaMatches
    .map((match) => stripTags(match[1] ?? ""))
    .filter((text) => text.length > 0);
  const metaByIcon = (icon: string): string | undefined => {
    for (const match of metaMatches) {
      if ((match[0] ?? "").includes(`c-icon--${icon}`)) {
        return stripTags(match[1] ?? "") || undefined;
      }
    }
    return undefined;
  };
  const company = metaByIcon("construction") ?? metas[0] ?? null;
  const locationText = metaByIcon("place") ?? metas[1];
  const contract = metaByIcon("resume") ?? metas[2];
  const postedText = firstMatch(
    card,
    /class="c-jobListView__passedDays"[^>]*>([\s\S]*?)<\/span\s*>/i,
  );

  const locationParts =
    locationText === undefined
      ? []
      : locationText
          .split("،")
          .map((part) => part.trim())
          .filter((part) => part.length > 0);
  const location: LocationSummary | null =
    locationText === undefined
      ? null
      : {
          province: locationParts[0],
          city: locationParts[1],
          text: locationText,
        };

  const workType =
    contract === undefined
      ? undefined
      : contract
          .replace(/\([^)]*\)/g, "")
          .replace(/^قرارداد\s*/, "")
          .trim();

  return {
    id: shortId,
    title: stripTags(titleHtml),
    company,
    location,
    salary: null,
    work_type: workType === "" ? undefined : workType,
    categories: [],
    contract,
    posted_text: postedText === undefined ? undefined : stripTags(postedText),
    meta: metas.length > 0 ? metas : undefined,
    url,
  };
}

function parseJobinjaSearch(html: string): JobSummary[] {
  const cards = jobinjaCards(html);
  if (cards.length === 0) {
    const hasNoResults =
      html.includes("c-jobSearch__noResult") || /نتیجه‌ای یافت نشد|نتیجه ای یافت نشد/.test(html);
    const hasList = html.includes("c-jobListView__list") || html.includes("o-listView__list");
    if (hasNoResults || hasList) {
      return [];
    }
    throw new JobsError(
      "Jobinja returned an unexpected page without a job list. The site may have changed or blocked this request; try again later.",
    );
  }
  return cards
    .map((card) => normalizeJobinjaCard(card))
    .filter((job): job is JobSummary => job !== undefined);
}

export function jobinjaSearchUrl(
  query: string,
  locationValue: string | undefined,
  page: number,
): string {
  const url = new URL(JOBINJA_SEARCH_ENDPOINT);
  // Jobinja's public search ignores ?q=; it reads its own filter parameters.
  url.searchParams.set("filters[keywords][0]", query);
  if (locationValue !== undefined) {
    url.searchParams.set("filters[locations][0]", locationValue);
  }
  if (page > 1) {
    url.searchParams.set("page", String(page));
  }
  return url.toString();
}

function jobinjaLocationApplied(job: JobSummary, location: JobinjaLocation): boolean {
  const shown = job.location?.text;
  if (shown === undefined) {
    return true;
  }
  return normalizePersian(shown)
    .toLowerCase()
    .includes(normalizePersian(location.value).toLowerCase());
}

export async function searchJobinja(options: SearchOptions): Promise<SearchResult> {
  const { query, page, city: cityInput } = validateSearchOptions(options);
  const location = cityInput === undefined ? undefined : await resolveJobinjaLocation(cityInput);
  const url = jobinjaSearchUrl(query, location?.value, page);

  const html = await fetchText(
    url,
    { method: "GET", redirect: "follow" },
    {
      cacheKey: url,
      accept: "text/html,application/xhtml+xml",
      malformedMessage:
        "Jobinja returned an empty page. The site may have changed or blocked this request; try again later.",
    },
  );

  const jobs = parseJobinjaSearch(html);

  const first = jobs[0];
  if (location !== undefined && first !== undefined && !jobinjaLocationApplied(first, location)) {
    throw new JobsError(
      `Jobinja did not apply the location filter "${location.label}" (the first result is in "${first.location?.text ?? "an unknown location"}"). Try a Persian city or province name such as "تهران" or "مشهد".`,
    );
  }

  return {
    source: JOBINJA_SOURCE,
    source_url: url,
    retrieved_at: new Date().toISOString(),
    query,
    city:
      location === undefined
        ? null
        : { input: cityInput ?? location.label, resolved: location.label, kind: location.kind },
    page,
    jobs,
  };
}

async function resolveJobinjaJobUrl(idOrUrl: string): Promise<string> {
  const input = idOrUrl.trim();
  if (/^https?:\/\//i.test(input)) {
    let url: URL;
    try {
      url = new URL(input);
    } catch {
      throw new JobsError(
        `"${idOrUrl}" is not a valid URL. Pass a Jobinja job URL such as https://jobinja.ir/companies/<company>/jobs/<short-id>/<slug>.`,
      );
    }
    if (url.hostname !== "jobinja.ir" && !url.hostname.endsWith(".jobinja.ir")) {
      throw new JobsError(`"${idOrUrl}" is not a Jobinja URL. Pass a URL from jobinja.ir.`);
    }
    if (!/\/companies\/[^/]+\/jobs\/[^/]+/.test(url.pathname)) {
      throw new JobsError(
        `"${idOrUrl}" is not a Jobinja job detail URL. It must look like https://jobinja.ir/companies/<company>/jobs/<short-id>/<slug>.`,
      );
    }
    return normalizeWebUrl(input, JOBINJA_WEB);
  }

  if (!/^[A-Za-z0-9_-]{3,20}$/.test(input)) {
    throw new JobsError(
      `"${idOrUrl}" is not a Jobinja job id or URL. Pass the short id from the job URL (for example "tyTA") or the full job URL.`,
    );
  }

  const searchUrl = jobinjaSearchUrl(input, undefined, 1);
  const html = await fetchText(
    searchUrl,
    { method: "GET", redirect: "follow" },
    {
      cacheKey: searchUrl,
      accept: "text/html,application/xhtml+xml",
      malformedMessage:
        "Jobinja returned an empty page while resolving the job id. Try again later.",
    },
  );
  const jobs = parseJobinjaSearch(html);
  const match = jobs.find((job) => job.id === input || job.url.includes(`/jobs/${input}/`));
  if (match === undefined) {
    throw new JobsError(
      `Jobinja job "${input}" was not found in the public search results. Pass the full job URL instead, such as https://jobinja.ir/companies/<company>/jobs/${input}/<slug>.`,
    );
  }
  return match.url;
}

function normalizeJobinjaDetail(html: string, url: string): JobDetail {
  const data = extractJsonLdJobPosting(html);
  if (data === undefined) {
    throw new JobsError(
      "Jobinja did not include public JobPosting data on this page. The job may have expired, or the page may be behind a login. Try another job or open the URL in a browser.",
    );
  }

  const organization = asObject(data["hiringOrganization"]);
  const baseSalary = asObject(data["baseSalary"]);
  const salaryValue = asObject(baseSalary?.["value"]);
  const salaryAmount = asNumber(baseSalary?.["value"]) ?? asNumber(salaryValue?.["value"]);
  const identifier = asObject(data["identifier"]);

  const shortId = (() => {
    try {
      return new URL(url).pathname.match(/\/companies\/[^/]+\/jobs\/([^/]+)/)?.[1];
    } catch {
      return undefined;
    }
  })();

  const title = firstString(data["title"]) ?? "(untitled)";
  const descriptionHtml = firstString(data["description"]);
  const companyName = firstString(organization?.["name"]);
  const companyDescription = firstString(organization?.["description"]);
  const companyLogo = firstString(organization?.["logo"]);
  const companyUrl = firstString(organization?.["sameAs"]);
  const salaryLabel = firstString(baseSalary?.["value"], baseSalary?.["description"]);

  const address = asObject(asObject(data["jobLocation"])?.["address"]);
  const country = firstString(asObject(address?.["addressCountry"])?.["name"]);
  const province = firstString(
    address?.["addressRegion"],
    asObject(address?.["addressRegion"])?.["name"],
  );
  const city = firstString(
    address?.["addressLocality"],
    asObject(address?.["addressLocality"])?.["name"],
  );
  const locationText = [province, city].filter((part) => part !== undefined).join("، ");
  const location: LocationSummary | null =
    locationText.length === 0 ? null : { country, province, city, text: locationText };

  return {
    id: shortId ?? firstString(identifier?.["value"]) ?? "",
    numeric_id: firstString(identifier?.["value"]),
    title,
    company: companyName ?? null,
    company_url: companyUrl === undefined ? undefined : normalizeWebUrl(companyUrl, JOBINJA_WEB),
    company_description: companyDescription,
    company_logo: companyLogo,
    location,
    salary:
      baseSalary === undefined
        ? null
        : {
            label: salaryLabel,
            min: salaryAmount,
            max: salaryAmount,
            currency: firstString(baseSalary?.["currency"]),
            unit: firstString(baseSalary?.["unitText"]),
          },
    work_type: firstString(data["employmentType"]),
    categories: [],
    is_remote:
      firstString(data["jobLocationType"])?.toUpperCase() === "TELECOMMUTE" ? true : undefined,
    description: descriptionHtml === undefined ? "" : htmlToText(descriptionHtml),
    employment_type: firstString(data["employmentType"]),
    applicant_location: firstString(asObject(data["applicantLocationRequirements"])?.["name"]),
    date_posted: firstString(data["datePosted"]),
    benefits: [],
    url,
  };
}

export async function getJobinjaJob(idOrUrl: string): Promise<JobDetailResult> {
  const url = await resolveJobinjaJobUrl(idOrUrl);
  const html = await fetchText(
    url,
    { method: "GET", redirect: "follow" },
    {
      cacheKey: url,
      accept: "text/html,application/xhtml+xml",
      notFoundMessage: `Jobinja job "${idOrUrl}" was not found (HTTP 404). Check the URL and try again.`,
      malformedMessage:
        "Jobinja returned an empty page. The job may have expired; try another job.",
    },
  );

  return {
    source: JOBINJA_SOURCE,
    source_url: url,
    retrieved_at: new Date().toISOString(),
    job: normalizeJobinjaDetail(html, url),
  };
}

export async function listJobinjaCategories(): Promise<CategoriesResult> {
  const url = JOBINJA_CATEGORIES_ENDPOINT;
  const raw = await fetchJson(
    url,
    { method: "GET" },
    {
      cacheKey: url,
      malformedMessage:
        "Jobinja returned an empty category list. The public endpoint may have changed; try again later.",
    },
  );
  const data = asArray(raw);
  if (data === undefined) {
    throw new JobsError(
      "Jobinja returned an unexpected category list. The public endpoint may have changed; try again later.",
    );
  }

  const mapped: Category[] = [];
  for (const item of data) {
    const object = asObject(item);
    if (object === undefined) {
      continue;
    }
    const id = asNumber(object["id"]);
    const name = firstString(object["name"], object["english_name"]);
    if (id === undefined || name === undefined) {
      continue;
    }
    const slug = firstString(object["machine_name"]);
    const nameEn = firstString(object["english_name"]);
    mapped.push({
      id: String(id),
      name,
      ...(slug === undefined ? {} : { slug }),
      ...(nameEn === undefined ? {} : { name_en: nameEn }),
    });
  }

  return {
    source: JOBINJA_SOURCE,
    source_url: url,
    retrieved_at: new Date().toISOString(),
    categories: mapped,
  };
}

// ---------------------------------------------------------------------------
// Dispatch
// ---------------------------------------------------------------------------

export async function searchJobs(source: JobSource, options: SearchOptions): Promise<SearchResult> {
  validateSource(source);
  return source === JOBVISION_SOURCE ? searchJobvision(options) : searchJobinja(options);
}

export async function getJob(source: JobSource, idOrUrl: string): Promise<JobDetailResult> {
  validateSource(source);
  return source === JOBVISION_SOURCE ? getJobvisionJob(idOrUrl) : getJobinjaJob(idOrUrl);
}

export async function listCategories(source: JobSource): Promise<CategoriesResult> {
  validateSource(source);
  return source === JOBVISION_SOURCE ? listJobvisionCategories() : listJobinjaCategories();
}
