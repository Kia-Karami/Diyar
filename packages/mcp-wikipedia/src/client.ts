const API_ORIGIN = "https://fa.wikipedia.org";
export const API_ENDPOINT = `${API_ORIGIN}/w/api.php`;
export const SUMMARY_ENDPOINT = `${API_ORIGIN}/api/rest_v1/page/summary`;

const USER_AGENT = "diyar-mcp/wikipedia (+https://github.com/Kia-Karami/Diyar)";
const REQUEST_TIMEOUT_MS = 15_000;
const MAX_RETRIES = 2;
const RETRY_BASE_DELAY_MS = 400;
const MAX_RETRY_DELAY_MS = 5_000;

const MAX_LINKS = 100;
const MAX_CATEGORIES = 100;
const MAX_SECTIONS = 100;

/** Read-only GET responses are cached in memory for five minutes. */
export const CACHE_TTL_MS = 5 * 60_000;
const CACHE_MAX_ENTRIES = 200;

export type WikipediaErrorCode =
  | "invalid_input"
  | "not_found"
  | "rate_limited"
  | "server_error"
  | "forbidden"
  | "http_error"
  | "invalid_response"
  | "network_error";

export class WikipediaError extends Error {
  readonly code: WikipediaErrorCode;
  readonly status: number | undefined;

  constructor(code: WikipediaErrorCode, message: string, status?: number) {
    super(message);
    this.name = "WikipediaError";
    this.code = code;
    this.status = status;
  }
}

export interface SearchHit {
  title: string;
  pageid: number | null;
  snippet: string;
  url: string;
}

export interface SearchResult {
  query: string;
  limit: number;
  total_hits: number;
  results: SearchHit[];
  source: string;
  retrieved_at: string;
}

export interface Thumbnail {
  url: string;
  width: number | null;
  height: number | null;
}

export interface SummaryResult {
  title: string;
  type: string | null;
  description: string | null;
  extract: string;
  thumbnail: Thumbnail | null;
  page_url: string;
  pageid: number | null;
  source: string;
  retrieved_at: string;
}

export interface PageSection {
  level: number;
  title: string;
  anchor: string | null;
  number: string | null;
}

export interface PageResult {
  title: string;
  pageid: number | null;
  page_url: string;
  extract: string;
  extract_truncated: boolean;
  sections: PageSection[];
  sections_error: string | null;
  links: string[];
  categories: string[];
  last_modified: string | null;
  last_revision_id: number | null;
  length_bytes: number | null;
  source: string;
  retrieved_at: string;
}

export interface RelatedResult {
  title: string;
  limit: number;
  results: SearchHit[];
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

function integer(value: unknown): number | null {
  return typeof value === "number" && Number.isInteger(value) ? value : null;
}

function boolean(value: unknown): boolean {
  return value === true;
}

function fromCodePoint(value: number): string {
  if (!Number.isInteger(value) || value < 0 || value > 0x10ffff) return "";
  return String.fromCodePoint(value);
}

const NAMED_ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
};

function decodeEntities(value: string): string {
  return value
    .replace(/&#x([0-9a-f]+);/gi, (_match, hex: string) => fromCodePoint(Number.parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_match, decimal: string) => fromCodePoint(Number.parseInt(decimal, 10)))
    .replace(/&([a-z]+);/gi, (match, name: string) => NAMED_ENTITIES[name.toLowerCase()] ?? match);
}

function plainTextSnippet(value: unknown): string {
  const raw = text(value);
  if (raw === null) return "";
  return decodeEntities(raw.replace(/<[^>]*>/g, ""))
    .replace(/\s+/g, " ")
    .trim();
}

function pageUrl(title: string): string {
  return `${API_ORIGIN}/wiki/${encodeURIComponent(title.replace(/ /g, "_"))}`;
}

function normalizeTitle(input: string): string {
  const title = input.trim().replace(/\s+/g, " ");
  if (title === "") {
    throw new WikipediaError(
      "invalid_input",
      "Title is empty. Pass an exact Persian Wikipedia article title, e.g. «حافظ».",
    );
  }
  return title;
}

function notFound(title: string): WikipediaError {
  return new WikipediaError(
    "not_found",
    `Persian Wikipedia has no page titled «${title}». Check the spelling, or use wikipedia_search to find the exact title.`,
    404,
  );
}

function statusError(status: number): WikipediaError {
  if (status === 404) {
    return new WikipediaError(
      "not_found",
      "Persian Wikipedia has no page for that title (HTTP 404). Check the spelling, or use wikipedia_search to find the exact title.",
      404,
    );
  }
  if (status === 429) {
    return new WikipediaError(
      "rate_limited",
      "Persian Wikipedia is rate-limiting this client (HTTP 429). Wait about a minute, then try again.",
      429,
    );
  }
  if (status === 403) {
    return new WikipediaError(
      "forbidden",
      "Persian Wikipedia refused the request (HTTP 403). Try again later; if it persists, the API may be blocking automated traffic.",
      403,
    );
  }
  if (status >= 500) {
    return new WikipediaError(
      "server_error",
      `Persian Wikipedia returned a server error (HTTP ${status}) after retries. Try again in a minute.`,
      status,
    );
  }
  return new WikipediaError(
    "http_error",
    `Persian Wikipedia returned HTTP ${status}. Try again; if it persists, the API may have changed.`,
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
      throw new WikipediaError(
        "network_error",
        "Could not reach Persian Wikipedia. Check the network connection, then try again.",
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

  throw new WikipediaError(
    "server_error",
    "Persian Wikipedia did not return a usable response after retries. Try again in a minute.",
  );
}

function remember(url: string, body: unknown, retrievedAt: string): void {
  if (cache.size >= CACHE_MAX_ENTRIES) {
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
    throw new WikipediaError(
      "invalid_response",
      `Persian Wikipedia returned a non-JSON response (HTTP ${response.status}). The API may be temporarily unavailable; try again later.`,
      response.status,
    );
  }

  const retrievedAt = new Date().toISOString();
  remember(url, body, retrievedAt);
  return { body, retrievedAt };
}

function firstPage(body: unknown): Record<string, unknown> | null {
  return record(array(get(body, "query", "pages"))[0]);
}

function searchHit(value: unknown): SearchHit | null {
  const entry = record(value);
  if (entry === null) return null;

  const title = text(entry.title);
  if (title === null) return null;

  return {
    title,
    pageid: integer(entry.pageid),
    snippet: plainTextSnippet(entry.snippet),
    url: pageUrl(title),
  };
}

function thumbnail(value: unknown): Thumbnail | null {
  const entry = record(value);
  if (entry === null) return null;

  const url = text(entry.source);
  if (url === null) return null;

  return {
    url,
    width: integer(entry.width),
    height: integer(entry.height),
  };
}

function categoryName(value: unknown): string | null {
  const title = text(value);
  if (title === null) return null;
  return title.replace(/^(?:رده|Category):\s*/i, "").trim() || null;
}

function messageOf(error: unknown): string {
  return error instanceof WikipediaError
    ? error.message
    : "Section data could not be loaded from Persian Wikipedia.";
}

export async function searchWikipedia(options: {
  query: string;
  limit?: number | undefined;
}): Promise<SearchResult> {
  const query = options.query.trim().replace(/\s+/g, " ");
  if (query === "") {
    throw new WikipediaError(
      "invalid_input",
      "Search query is empty. Pass a phrase in Persian or English, e.g. «ایران».",
    );
  }

  const limit = options.limit ?? 10;
  if (!Number.isInteger(limit) || limit < 1 || limit > 50) {
    throw new WikipediaError(
      "invalid_input",
      "limit must be an integer from 1 to 50. Use 10 for a short result list.",
    );
  }

  const params = new URLSearchParams({
    action: "query",
    format: "json",
    formatversion: "2",
    utf8: "1",
    list: "search",
    srsearch: query,
    srlimit: String(limit),
    srprop: "snippet|timestamp|wordcount",
  });

  const { body, retrievedAt } = await requestJson(`${API_ENDPOINT}?${params.toString()}`);
  const results: SearchHit[] = [];
  for (const entry of array(get(body, "query", "search"))) {
    const hit = searchHit(entry);
    if (hit !== null) results.push(hit);
  }

  return {
    query,
    limit,
    total_hits: integer(get(body, "query", "searchinfo", "totalhits")) ?? results.length,
    results,
    source: API_ENDPOINT,
    retrieved_at: retrievedAt,
  };
}

function summaryFromRest(
  body: unknown,
  requestedTitle: string,
  retrievedAt: string,
): SummaryResult {
  const title = text(get(body, "title")) ?? requestedTitle;
  return {
    title,
    type: text(get(body, "type")),
    description: text(get(body, "description")),
    extract: text(get(body, "extract")) ?? "",
    thumbnail: thumbnail(get(body, "thumbnail")),
    page_url: text(get(body, "content_urls", "desktop", "page")) ?? pageUrl(title),
    pageid: integer(get(body, "pageid")),
    source: SUMMARY_ENDPOINT,
    retrieved_at: retrievedAt,
  };
}

async function summaryFromActionApi(title: string): Promise<SummaryResult> {
  const params = new URLSearchParams({
    action: "query",
    format: "json",
    formatversion: "2",
    utf8: "1",
    prop: "extracts|pageimages|info|description",
    titles: title,
    redirects: "1",
    exintro: "1",
    explaintext: "1",
    exchars: "1200",
    piprop: "thumbnail",
    pithumbsize: "330",
    inprop: "url",
  });

  const { body, retrievedAt } = await requestJson(`${API_ENDPOINT}?${params.toString()}`);
  const page = firstPage(body);
  if (page === null || boolean(page.missing)) throw notFound(title);

  const resolvedTitle = text(page.title) ?? title;
  return {
    title: resolvedTitle,
    type: "standard",
    description: text(page.description),
    extract: text(page.extract) ?? "",
    thumbnail: thumbnail(page.thumbnail),
    page_url: text(page.fullurl) ?? pageUrl(resolvedTitle),
    pageid: integer(page.pageid),
    source: API_ENDPOINT,
    retrieved_at: retrievedAt,
  };
}

export async function getSummary(titleInput: string): Promise<SummaryResult> {
  const title = normalizeTitle(titleInput);

  try {
    const { body, retrievedAt } = await requestJson(
      `${SUMMARY_ENDPOINT}/${encodeURIComponent(title)}`,
    );
    return summaryFromRest(body, title, retrievedAt);
  } catch (error) {
    // A 404 means the page really is missing. Any other REST failure falls back to
    // the action API, which exposes the same summary fields.
    if (error instanceof WikipediaError && error.code === "not_found") throw error;
    return summaryFromActionApi(title);
  }
}

async function fetchSections(title: string): Promise<PageSection[]> {
  const params = new URLSearchParams({
    action: "parse",
    format: "json",
    formatversion: "2",
    utf8: "1",
    page: title,
    prop: "tocdata",
    disablelimitreport: "1",
  });

  const { body } = await requestJson(`${API_ENDPOINT}?${params.toString()}`);
  const sections: PageSection[] = [];
  for (const entry of array(get(body, "parse", "tocdata", "sections"))) {
    const item = record(entry);
    if (item === null) continue;

    const line = text(item.line);
    if (line === null) continue;

    sections.push({
      level: integer(item.tocLevel) ?? integer(item.hLevel) ?? 1,
      title: line,
      anchor: text(item.anchor),
      number: text(item.number),
    });
    if (sections.length >= MAX_SECTIONS) break;
  }
  return sections;
}

export async function getPage(options: {
  title: string;
  maxExtractChars?: number | undefined;
}): Promise<PageResult> {
  const title = normalizeTitle(options.title);
  const maxChars = options.maxExtractChars ?? 4000;
  if (!Number.isInteger(maxChars) || maxChars < 200 || maxChars > 20_000) {
    throw new WikipediaError(
      "invalid_input",
      "max_extract_chars must be an integer from 200 to 20000. Use 4000 for a short extract.",
    );
  }

  const params = new URLSearchParams({
    action: "query",
    format: "json",
    formatversion: "2",
    utf8: "1",
    prop: "extracts|links|categories|revisions|info",
    titles: title,
    redirects: "1",
    explaintext: "1",
    exlimit: "1",
    plnamespace: "0",
    pllimit: String(MAX_LINKS),
    clshow: "!hidden",
    cllimit: String(MAX_CATEGORIES),
    rvprop: "timestamp",
    inprop: "url",
  });

  const { body, retrievedAt } = await requestJson(`${API_ENDPOINT}?${params.toString()}`);
  const page = firstPage(body);
  if (page === null || boolean(page.missing)) throw notFound(title);

  const resolvedTitle = text(page.title) ?? title;
  const rawExtract = text(page.extract) ?? "";
  const extractTruncated = rawExtract.length > maxChars;
  const extract = extractTruncated ? rawExtract.slice(0, maxChars).trimEnd() : rawExtract;

  let sections: PageSection[] = [];
  let sectionsError: string | null = null;
  try {
    sections = await fetchSections(resolvedTitle);
  } catch (error) {
    sectionsError = messageOf(error);
  }

  const links = array(page.links)
    .map((link) => text(get(link, "title")))
    .filter((link): link is string => link !== null);

  const categories = array(page.categories)
    .map((category) => categoryName(get(category, "title")))
    .filter((category): category is string => category !== null);

  const revision = record(array(page.revisions)[0]);

  return {
    title: resolvedTitle,
    pageid: integer(page.pageid),
    page_url: text(page.fullurl) ?? pageUrl(resolvedTitle),
    extract,
    extract_truncated: extractTruncated,
    sections,
    sections_error: sectionsError,
    links: links.slice(0, MAX_LINKS),
    categories: categories.slice(0, MAX_CATEGORIES),
    last_modified: text(get(revision, "timestamp")),
    last_revision_id: integer(page.lastrevid),
    length_bytes: integer(page.length),
    source: API_ENDPOINT,
    retrieved_at: retrievedAt,
  };
}

async function resolveTitle(
  title: string,
): Promise<{ title: string; pageid: number | null } | null> {
  const params = new URLSearchParams({
    action: "query",
    format: "json",
    formatversion: "2",
    utf8: "1",
    prop: "info",
    titles: title,
    redirects: "1",
  });

  const { body } = await requestJson(`${API_ENDPOINT}?${params.toString()}`);
  const page = firstPage(body);
  if (page === null || boolean(page.missing)) return null;

  return {
    title: text(page.title) ?? title,
    pageid: integer(page.pageid),
  };
}

export async function getRelated(options: {
  title: string;
  limit?: number | undefined;
}): Promise<RelatedResult> {
  const title = normalizeTitle(options.title);
  const limit = options.limit ?? 10;
  if (!Number.isInteger(limit) || limit < 1 || limit > 20) {
    throw new WikipediaError(
      "invalid_input",
      "limit must be an integer from 1 to 20. Use 10 for a short related-pages list.",
    );
  }

  const resolved = await resolveTitle(title);
  if (resolved === null) throw notFound(title);

  // The REST page/related endpoint was decommissioned (Wikimedia T376297).
  // CirrusSearch's `morelike:` operator provides related pages through the
  // standard action API instead.
  const params = new URLSearchParams({
    action: "query",
    format: "json",
    formatversion: "2",
    utf8: "1",
    list: "search",
    srsearch: `morelike:${resolved.title}`,
    srlimit: String(limit + 1),
    srprop: "snippet|timestamp|wordcount",
  });

  const { body, retrievedAt } = await requestJson(`${API_ENDPOINT}?${params.toString()}`);
  const results: SearchHit[] = [];
  for (const entry of array(get(body, "query", "search"))) {
    const hit = searchHit(entry);
    if (hit === null) continue;
    if (resolved.pageid !== null && hit.pageid === resolved.pageid) continue;

    results.push(hit);
    if (results.length >= limit) break;
  }

  return {
    title: resolved.title,
    limit,
    results,
    source: API_ENDPOINT,
    retrieved_at: retrievedAt,
  };
}
