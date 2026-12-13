const API_ORIGIN = "https://api.ganjoor.net";
const SITE_ORIGIN = "https://ganjoor.net";
const API_BASE = `${API_ORIGIN}/api/ganjoor`;
const USER_AGENT = "diyar-mcp/ganjoor (+https://github.com/Kia-Karami/Diyar)";
const REQUEST_TIMEOUT_MS = 15_000;
const MAX_RETRIES = 2;
const RETRY_BASE_DELAY_MS = 400;
const MAX_RETRY_DELAY_MS = 5_000;

/** GET responses are cached in memory for five minutes. */
export const CACHE_TTL_MS = 5 * 60_000;
export const POETS_ENDPOINT = `${API_BASE}/poets`;
export const SEARCH_ENDPOINT = `${API_BASE}/poems/search`;

export function poetEndpoint(id: number): string {
  return `${API_BASE}/poet/${id}`;
}

export function poemEndpoint(id: number): string {
  return `${API_BASE}/poem/${id}`;
}

export type GanjoorErrorCode =
  | "invalid_input"
  | "not_found"
  | "rate_limited"
  | "server_error"
  | "http_error"
  | "invalid_response"
  | "network_error";

export class GanjoorError extends Error {
  readonly code: GanjoorErrorCode;
  readonly status: number | undefined;

  constructor(code: GanjoorErrorCode, message: string, status?: number) {
    super(message);
    this.name = "GanjoorError";
    this.code = code;
    this.status = status;
  }
}

export interface PoetSummary {
  id: number;
  name: string;
  nickname: string | null;
  /** Lunar Hijri (AH) year, as stored by Ganjoor. */
  birth_year_lh: number | null;
  birth_year_valid: boolean;
  /** Lunar Hijri (AH) year, as stored by Ganjoor. */
  death_year_lh: number | null;
  death_year_valid: boolean;
  root_category_id: number | null;
  url: string | null;
  image_url: string | null;
  birth_place: string | null;
  death_place: string | null;
}

export interface ListPoetsResult {
  query: string | null;
  count: number;
  total_available: number;
  poets: PoetSummary[];
  source: string;
  retrieved_at: string;
}

export interface CategoryRef {
  id: number;
  title: string;
  url: string | null;
}

export interface PoetProfile {
  id: number;
  name: string;
  nickname: string | null;
  description: string | null;
  /** Lunar Hijri (AH) year, as stored by Ganjoor. */
  birth_year_lh: number | null;
  birth_year_valid: boolean;
  /** Lunar Hijri (AH) year, as stored by Ganjoor. */
  death_year_lh: number | null;
  death_year_valid: boolean;
  birth_place: string | null;
  death_place: string | null;
  url: string | null;
  image_url: string | null;
}

export interface GetPoetResult {
  poet: PoetProfile;
  root_category: CategoryRef | null;
  categories: CategoryRef[];
  source: string;
  retrieved_at: string;
}

export interface Verse {
  id: number | null;
  order: number | null;
  couplet_index: number | null;
  position: number | null;
  text: string;
  couplet_summary: string | null;
}

export interface PoemCategory {
  id: number | null;
  title: string | null;
  ancestors: CategoryRef[];
}

export interface PoemResult {
  id: number;
  title: string;
  full_title: string;
  poet: { id: number | null; name: string | null };
  category: PoemCategory;
  verses: Verse[];
  plain_text: string | null;
  page_url: string | null;
  source: string;
  retrieved_at: string;
}

export interface SearchHit {
  id: number;
  title: string;
  full_title: string;
  poet: { id: number | null; name: string | null };
  category: { id: number | null; title: string | null };
  page_url: string | null;
  snippet: string;
  matched_lines: string[];
}

export interface SearchResult {
  query: string;
  page: number;
  page_size: number;
  count: number;
  results: SearchHit[];
  note: string;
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

function invalidShape(detail: string): GanjoorError {
  return new GanjoorError(
    "invalid_response",
    `Ganjoor returned an unexpected response (missing ${detail}). The public API may have changed; try again later.`,
  );
}

function absolute(base: string, path: string | null): string | null {
  if (path === null) return null;
  if (/^https?:\/\//i.test(path)) return path;
  return `${base}${path.startsWith("/") ? "" : "/"}${path}`;
}

function pageUrl(path: string | null): string | null {
  return absolute(SITE_ORIGIN, path);
}

function apiUrl(path: string | null): string | null {
  return absolute(API_ORIGIN, path);
}

function mapPoet(value: unknown): PoetSummary | null {
  const poet = record(value);
  if (poet === null) return null;

  const id = number(poet.id);
  if (id === null) return null;

  return {
    id,
    name: text(poet.name) ?? `Poet ${id}`,
    nickname: text(poet.nickname),
    birth_year_lh: number(poet.birthYearInLHijri),
    birth_year_valid: boolean(poet.validBirthDate),
    death_year_lh: number(poet.deathYearInLHijri),
    death_year_valid: boolean(poet.validDeathDate),
    root_category_id: number(poet.rootCatId),
    url: pageUrl(text(poet.fullUrl)),
    image_url: apiUrl(text(poet.imageUrl)),
    birth_place: text(poet.birthPlace),
    death_place: text(poet.deathPlace),
  };
}

function mapPoetProfile(value: unknown): PoetProfile | null {
  const poet = record(value);
  if (poet === null) return null;

  const id = number(poet.id);
  if (id === null) return null;

  return {
    id,
    name: text(poet.name) ?? `Poet ${id}`,
    nickname: text(poet.nickname),
    description: text(poet.description),
    birth_year_lh: number(poet.birthYearInLHijri),
    birth_year_valid: boolean(poet.validBirthDate),
    death_year_lh: number(poet.deathYearInLHijri),
    death_year_valid: boolean(poet.validDeathDate),
    birth_place: text(poet.birthPlace),
    death_place: text(poet.deathPlace),
    url: pageUrl(text(poet.fullUrl)),
    image_url: apiUrl(text(poet.imageUrl)),
  };
}

function mapCategory(value: unknown): CategoryRef | null {
  const cat = record(value);
  if (cat === null) return null;

  const id = number(cat.id);
  if (id === null) return null;

  return {
    id,
    title: text(cat.title) ?? `Category ${id}`,
    url: pageUrl(text(cat.fullUrl)),
  };
}

function mapCategories(value: unknown): CategoryRef[] {
  return array(value)
    .map(mapCategory)
    .filter((cat): cat is CategoryRef => cat !== null);
}

function mapVerse(value: unknown): Verse | null {
  const verse = record(value);
  if (verse === null) return null;

  const verseText = text(verse.text);
  if (verseText === null) return null;

  return {
    id: number(verse.id),
    order: number(verse.vOrder),
    couplet_index: number(verse.coupletIndex),
    position: number(verse.versePosition),
    text: verseText,
    couplet_summary: text(verse.coupletSummary),
  };
}

function poemPageUrl(value: unknown): string | null {
  const poem = record(value);
  if (poem === null) return null;
  return pageUrl(text(poem.fullUrl));
}

function snippetAround(source: string, query: string): string {
  const index = source.indexOf(query);
  if (index === -1) {
    const firstLine = source.split(/\r?\n/).find((line) => line.trim() !== "");
    const fallback = (firstLine ?? source).trim();
    return fallback.length > 160 ? `${fallback.slice(0, 160)}…` : fallback;
  }

  const radius = 80;
  const start = Math.max(0, index - radius);
  const end = Math.min(source.length, index + query.length + radius);
  const excerpt = source.slice(start, end).replace(/\r?\n/g, " ").trim();
  return `${start > 0 ? "…" : ""}${excerpt}${end < source.length ? "…" : ""}`;
}

function matchedLines(source: string, query: string): string[] {
  return source
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line !== "" && line.includes(query))
    .slice(0, 3);
}

function positiveId(value: number, label: string): number {
  if (!Number.isInteger(value) || value <= 0) {
    throw new GanjoorError(
      "invalid_input",
      `Pass a positive integer ${label} (for example 2 for Hafez). Use ganjoor_list_poets or ganjoor_search to find an id.`,
    );
  }
  return value;
}

function statusError(status: number): GanjoorError {
  if (status === 404) {
    return new GanjoorError(
      "not_found",
      "Ganjoor returned 404 (not found). Check the numeric id; it may not exist. Use ganjoor_list_poets or ganjoor_search to find a valid id, then try again.",
      404,
    );
  }
  if (status === 429) {
    return new GanjoorError(
      "rate_limited",
      "Ganjoor is rate-limiting this client (HTTP 429). Wait about a minute, then try again.",
      429,
    );
  }
  if (status >= 500) {
    return new GanjoorError(
      "server_error",
      `Ganjoor's API returned a server error (HTTP ${status}) after retries. Try again in a minute.`,
      status,
    );
  }
  return new GanjoorError(
    "http_error",
    `Ganjoor returned HTTP ${status}. Try again; if it persists, the public API may have changed.`,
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
      throw new GanjoorError(
        "network_error",
        "Could not reach Ganjoor. Check the network connection, then try again.",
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

  throw new GanjoorError(
    "server_error",
    "Ganjoor did not return a usable response after retries. Try again in a minute.",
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
    throw new GanjoorError(
      "invalid_response",
      `Ganjoor returned a non-JSON response (HTTP ${response.status}). The public API may have changed; try again later.`,
      response.status,
    );
  }

  const retrievedAt = new Date().toISOString();
  remember(url, body, retrievedAt);
  return { body, retrievedAt };
}

export async function listPoets(options: {
  query?: string | undefined;
  limit?: number | undefined;
}): Promise<ListPoetsResult> {
  const query = options.query?.trim() ?? "";
  const limit = options.limit ?? 500;
  if (!Number.isInteger(limit) || limit < 1 || limit > 500) {
    throw new GanjoorError(
      "invalid_input",
      "Limit must be an integer from 1 to 500. Ganjoor currently lists about 250 published poets.",
    );
  }

  const { body, retrievedAt } = await requestJson(POETS_ENDPOINT);
  if (!Array.isArray(body)) throw invalidShape("poets[]");

  const all = body.map(mapPoet).filter((poet): poet is PoetSummary => poet !== null);

  const filtered =
    query === ""
      ? all
      : all.filter(
          (poet) => poet.name.includes(query) || (poet.nickname?.includes(query) ?? false),
        );

  return {
    query: query === "" ? null : query,
    count: Math.min(filtered.length, limit),
    total_available: all.length,
    poets: filtered.slice(0, limit),
    source: POETS_ENDPOINT,
    retrieved_at: retrievedAt,
  };
}

export async function getPoet(poetId: number): Promise<GetPoetResult> {
  const id = positiveId(poetId, "poet id");
  const source = poetEndpoint(id);
  const { body, retrievedAt } = await requestJson(source);

  const root = record(body);
  if (root === null) throw invalidShape("poet object");

  const poet = mapPoetProfile(root.poet);
  if (poet === null) throw invalidShape("poet");

  const cat = record(root.cat);
  return {
    poet,
    root_category: cat === null ? null : mapCategory(cat),
    categories: cat === null ? [] : mapCategories(cat.children),
    source,
    retrieved_at: retrievedAt,
  };
}

export async function getPoem(poemId: number): Promise<PoemResult> {
  const id = positiveId(poemId, "poem id");
  const params = new URLSearchParams({
    catInfo: "true",
    catPoems: "false",
    rhymes: "false",
    recitations: "false",
    images: "false",
    songs: "false",
    comments: "false",
    verseDetails: "true",
    navigation: "false",
    relatedpoems: "false",
  });
  const source = `${poemEndpoint(id)}?${params.toString()}`;
  const { body, retrievedAt } = await requestJson(source);

  const poem = record(body);
  if (poem === null) throw invalidShape("poem object");

  const poemIdValue = number(poem.id);
  if (poemIdValue === null) throw invalidShape("poem.id");
  if (!Array.isArray(poem.verses)) throw invalidShape("poem.verses[]");

  const categoryBody = record(poem.category);
  const categoryCat = record(categoryBody?.cat);
  const categoryPoet = record(categoryBody?.poet);

  return {
    id: poemIdValue,
    title: text(poem.title) ?? `Poem ${poemIdValue}`,
    full_title: text(poem.fullTitle) ?? text(poem.title) ?? `Poem ${poemIdValue}`,
    poet: {
      id: number(categoryPoet?.id),
      name: text(categoryPoet?.name),
    },
    category: {
      id: number(categoryCat?.id),
      title: text(categoryCat?.title),
      ancestors: mapCategories(categoryCat?.ancestors),
    },
    verses: poem.verses.map(mapVerse).filter((verse): verse is Verse => verse !== null),
    plain_text: text(poem.plainText),
    page_url: poemPageUrl(poem),
    source,
    retrieved_at: retrievedAt,
  };
}

export async function searchPoems(options: {
  query: string;
  page?: number | undefined;
  pageSize?: number | undefined;
  poetId?: number | undefined;
  categoryId?: number | undefined;
}): Promise<SearchResult> {
  const query = options.query.trim();
  if (query === "") {
    throw new GanjoorError(
      "invalid_input",
      "Search query is empty. Pass a Persian word or phrase, e.g. «عشق».",
    );
  }

  const page = options.page ?? 1;
  if (!Number.isInteger(page) || page < 1 || page > 100) {
    throw new GanjoorError("invalid_input", "Page must be an integer from 1 to 100.");
  }

  const pageSize = options.pageSize ?? 10;
  if (!Number.isInteger(pageSize) || pageSize < 1 || pageSize > 25) {
    throw new GanjoorError(
      "invalid_input",
      "page_size must be an integer from 1 to 25. Ganjoor returns full poem objects, so the server caps each page.",
    );
  }

  const params = new URLSearchParams({
    term: query,
    PageNumber: String(page),
    PageSize: String(pageSize),
  });
  if (options.poetId !== undefined) {
    params.set("poetId", String(positiveId(options.poetId, "poet id")));
  }
  if (options.categoryId !== undefined) {
    params.set("catId", String(positiveId(options.categoryId, "category id")));
  }

  const { body, retrievedAt } = await requestJson(`${SEARCH_ENDPOINT}?${params.toString()}`);
  if (!Array.isArray(body)) throw invalidShape("search results[]");

  const results: SearchHit[] = [];
  for (const item of body) {
    const poem = record(item);
    if (poem === null) continue;

    const id = number(poem.id);
    if (id === null) continue;

    const plainText = text(poem.plainText) ?? "";
    const categoryBody = record(poem.category);
    const categoryPoet = record(categoryBody?.poet);
    const categoryCat = record(categoryBody?.cat);

    results.push({
      id,
      title: text(poem.title) ?? `Poem ${id}`,
      full_title: text(poem.fullTitle) ?? text(poem.title) ?? `Poem ${id}`,
      poet: {
        id: number(categoryPoet?.id),
        name: text(categoryPoet?.name),
      },
      category: {
        id: number(categoryCat?.id),
        title: text(categoryCat?.title),
      },
      page_url: poemPageUrl(poem),
      snippet: snippetAround(plainText, query),
      matched_lines: matchedLines(plainText, query),
    });
  }

  return {
    query,
    page,
    page_size: pageSize,
    count: results.length,
    results,
    note: "Snippets are excerpts of each poem's plain text. Call ganjoor_get_poem with an id for the exact verses. Ganjoor's search API does not return a total result count.",
    source: SEARCH_ENDPOINT,
    retrieved_at: retrievedAt,
  };
}
