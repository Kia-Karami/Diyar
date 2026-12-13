const API_ORIGIN = "https://cdn.tsetmc.com";
const USER_AGENT = "diyar-mcp/tsetmc (+https://github.com/Kia-Karami/Diyar)";
const REQUEST_TIMEOUT_MS = 15_000;
const IDENTITY_TIMEOUT_MS = 6_000;
const MAX_RETRIES = 2;
const RETRY_BASE_DELAY_MS = 400;
const MAX_RETRY_DELAY_MS = 5_000;
const MAX_CACHE_ENTRIES = 200;
const DEFAULT_SEARCH_LIMIT = 10;
const MAX_SEARCH_LIMIT = 20;
const DEFAULT_HISTORY_DAYS = 30;
const MAX_HISTORY_DAYS = 200;

export const CACHE_TTL_MS = 60_000;

export const SEARCH_ENDPOINT = `${API_ORIGIN}/api/Instrument/GetInstrumentSearch`;
export const IDENTITY_ENDPOINT = `${API_ORIGIN}/api/Instrument/GetInstrumentIdentity`;
export const QUOTE_ENDPOINT = `${API_ORIGIN}/api/ClosingPrice/GetClosingPriceInfo`;
export const HISTORY_ENDPOINT = `${API_ORIGIN}/api/ClosingPrice/GetClosingPriceDailyList`;
export const MARKET_OVERVIEW_ENDPOINT = `${API_ORIGIN}/api/MarketData/GetMarketOverview`;

export function searchEndpoint(query: string): string {
  return `${SEARCH_ENDPOINT}/${encodeURIComponent(query)}`;
}

export function identityEndpoint(id: string): string {
  return `${IDENTITY_ENDPOINT}/${encodeURIComponent(id)}`;
}

export function quoteEndpoint(id: string): string {
  return `${QUOTE_ENDPOINT}/${encodeURIComponent(id)}`;
}

export function historyEndpoint(id: string, rows: number): string {
  return `${HISTORY_ENDPOINT}/${encodeURIComponent(id)}/${rows}`;
}

export function marketOverviewEndpoint(market: number): string {
  return `${MARKET_OVERVIEW_ENDPOINT}/${market}`;
}

export type TsetmcErrorCode =
  | "invalid_input"
  | "not_found"
  | "rate_limited"
  | "forbidden"
  | "server_error"
  | "http_error"
  | "invalid_response"
  | "network_error";

export class TsetmcError extends Error {
  readonly code: TsetmcErrorCode;
  readonly status: number | undefined;

  constructor(code: TsetmcErrorCode, message: string, status?: number) {
    super(message);
    this.name = "TsetmcError";
    this.code = code;
    this.status = status;
  }
}

export interface SymbolSummary {
  /** TSETMC instrument code (`insCode`). Numeric, kept as a string to avoid precision loss. */
  id: string;
  /** Persian ticker, e.g. «فولاد». */
  ticker: string | null;
  /** Persian instrument name, e.g. «فولاد مباركه اصفهان». */
  name: string | null;
  /** Market name from the search feed, e.g. «بازار بورس». */
  market: string | null;
  /** Board / sub-market, e.g. «بازار دوم (تابلوی فرعی) بورس». */
  board: string | null;
  /** ISIN (`cIsin`), e.g. «IRO1FOLD0009». May be null when enrichment is unavailable. */
  isin: string | null;
}

export interface SearchResult {
  query: string;
  /** The query actually sent to TSETMC. It can differ when a ZWNJ variant was needed. */
  query_used: string;
  /** Number of instruments the API matched before the limit was applied. */
  total_matches: number;
  /** Number of symbols returned in this response. */
  count: number;
  symbols: SymbolSummary[];
  source: string;
  retrieved_at: string;
}

export interface QuoteResult {
  id: string;
  isin: string | null;
  ticker: string | null;
  name: string | null;
  market: string | null;
  /** Last traded price in Rial (IRR). */
  last_price: number | null;
  /** Closing price in Rial. */
  close: number | null;
  open: number | null;
  high: number | null;
  low: number | null;
  yesterday_close: number | null;
  /** last_price - yesterday_close. Computed because the API's priceChange can be 0 intraday. */
  change: number | null;
  change_percent: number | null;
  /** Traded shares. */
  volume: number | null;
  /** Traded value in Rial. */
  value: number | null;
  /** Number of trades. */
  trades: number | null;
  /** Trading date in Gregorian ISO form (YYYY-MM-DD). */
  date: string | null;
  /** Last trade time in Tehran local time (HH:MM:SS). */
  time: string | null;
  /** Per-instrument trading state, e.g. «مجاز» (allowed) or «متوقف» (halted). */
  market_state: string | null;
  market_state_code: string | null;
  under_supervision: boolean | null;
  currency: "IRR";
  source: string;
  retrieved_at: string;
}

export interface HistoryRow {
  date: string;
  time: string | null;
  open: number | null;
  high: number | null;
  low: number | null;
  close: number | null;
  last: number | null;
  yesterday_close: number | null;
  change: number | null;
  change_percent: number | null;
  volume: number | null;
  value: number | null;
  trades: number | null;
}

export interface HistoryResult {
  id: string;
  isin: string | null;
  ticker: string | null;
  name: string | null;
  market: string | null;
  requested_rows: number;
  count: number;
  /** The API returns the most recent trading day first. */
  order: "newest_first";
  rows: HistoryRow[];
  currency: "IRR";
  source: string;
  retrieved_at: string;
}

export interface MarketSnapshot {
  market_code: number;
  market: string;
  index_last_value: number | null;
  index_change: number | null;
  index_change_percent: number | null;
  equal_weighted_index: number | null;
  equal_weighted_change: number | null;
  /** Number of trades. */
  trades: number | null;
  /** Traded value in Rial. */
  value: number | null;
  /** Traded shares. */
  volume: number | null;
  /** Total market capitalization in Rial. */
  market_value: number | null;
  base_market_value: number | null;
  date: string | null;
  time: string | null;
  market_state: string | null;
  market_state_code: string | null;
}

export interface MarketOverviewResult {
  markets: MarketSnapshot[];
  unavailable: Array<{ market_code: number; market: string; error: string }>;
  source: string;
  sources: string[];
  retrieved_at: string;
}

interface CachedResponse {
  body: unknown;
  retrievedAt: string;
  expiresAt: number;
}

const cache = new Map<string, CachedResponse>();

/** Exposed for tests; not part of the tool surface. */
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
  return typeof value === "string" && value.trim() !== "" ? value.trim() : null;
}

function number(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function positiveOrNull(value: unknown): number | null {
  const parsed = number(value);
  return parsed !== null && parsed > 0 ? parsed : null;
}

function round(value: number, digits: number): number {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

function percentChange(change: number | null, base: number | null): number | null {
  if (change === null || base === null || base <= 0) return null;
  return round((change / base) * 100, 4);
}

function dateFromDEven(value: number | null): string | null {
  if (value === null || !Number.isInteger(value)) return null;
  const raw = String(value).padStart(8, "0");
  if (!/^\d{8}$/.test(raw)) return null;
  const year = raw.slice(0, 4);
  const month = raw.slice(4, 6);
  const day = raw.slice(6, 8);
  const monthNumber = Number(month);
  const dayNumber = Number(day);
  if (monthNumber < 1 || monthNumber > 12 || dayNumber < 1 || dayNumber > 31) return null;
  return `${year}-${month}-${day}`;
}

function timeFromHEven(value: number | null): string | null {
  if (value === null || !Number.isInteger(value) || value <= 0) return null;
  const raw = String(value).padStart(6, "0");
  if (!/^\d{6}$/.test(raw)) return null;
  const hours = Number(raw.slice(0, 2));
  const minutes = Number(raw.slice(2, 4));
  const seconds = Number(raw.slice(4, 6));
  if (hours > 23 || minutes > 59 || seconds > 59) return null;
  return `${raw.slice(0, 2)}:${raw.slice(2, 4)}:${raw.slice(4, 6)}`;
}

function invalidShape(detail: string): TsetmcError {
  return new TsetmcError(
    "invalid_response",
    `TSETMC returned an unexpected response (missing ${detail}). The public API may have changed; try again later.`,
  );
}

function statusError(status: number): TsetmcError {
  if (status === 404) {
    return new TsetmcError(
      "not_found",
      "TSETMC returned 404 (not found). Search for the symbol first with tsetmc_search_symbol, then pass its numeric id (insCode).",
      404,
    );
  }
  if (status === 429) {
    return new TsetmcError(
      "rate_limited",
      "TSETMC is rate-limiting this client (HTTP 429). Wait about a minute, then try again.",
      429,
    );
  }
  if (status === 403) {
    return new TsetmcError(
      "forbidden",
      "TSETMC blocked this request (HTTP 403). Wait a moment and retry; do not increase the request rate.",
      403,
    );
  }
  if (status >= 500) {
    return new TsetmcError(
      "server_error",
      `TSETMC's API returned a server error (HTTP ${status}) after retries. If you passed a numeric id, verify it with tsetmc_search_symbol; otherwise try again in a minute.`,
      status,
    );
  }
  return new TsetmcError(
    "http_error",
    `TSETMC returned HTTP ${status}. Try again; if it persists, the public API may have changed.`,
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

function remember(url: string, body: unknown, retrievedAt: string): void {
  if (cache.size >= MAX_CACHE_ENTRIES) {
    const oldest = cache.keys().next().value;
    if (typeof oldest === "string") cache.delete(oldest);
  }
  cache.set(url, {
    body,
    retrievedAt,
    expiresAt: Date.now() + CACHE_TTL_MS,
  });
}

interface RequestOptions {
  timeoutMs?: number;
  retries?: number;
}

async function requestJson(
  url: string,
  options: RequestOptions = {},
): Promise<{ body: unknown; retrievedAt: string }> {
  const timeoutMs = options.timeoutMs ?? REQUEST_TIMEOUT_MS;
  const retries = options.retries ?? MAX_RETRIES;

  const cached = cache.get(url);
  if (cached !== undefined && cached.expiresAt > Date.now()) {
    return { body: cached.body, retrievedAt: cached.retrievedAt };
  }

  const headers: Record<string, string> = {
    Accept: "application/json",
    "Accept-Language": "fa-IR,fa;q=0.9,en;q=0.8",
    "User-Agent": USER_AGENT,
  };

  for (let attempt = 0; attempt <= retries; attempt += 1) {
    let response: Response;
    try {
      response = await fetch(url, {
        method: "GET",
        headers,
        redirect: "follow",
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (error: unknown) {
      const name = error instanceof Error ? error.name : "";
      throw new TsetmcError(
        "network_error",
        name === "TimeoutError"
          ? `TSETMC did not respond within ${Math.round(timeoutMs / 1000)} seconds. Check the network connection and try again.`
          : "Could not reach TSETMC. Check the network connection, then try again.",
      );
    }

    const retryable = response.status === 429 || response.status >= 500;
    if (retryable) {
      if (attempt === retries) throw statusError(response.status);
      const wait =
        retryAfterMs(response.headers.get("retry-after")) ??
        Math.min(RETRY_BASE_DELAY_MS * 2 ** attempt, MAX_RETRY_DELAY_MS);
      await sleep(wait);
      continue;
    }

    if (!response.ok) throw statusError(response.status);

    const raw = await response.text();
    let body: unknown;
    try {
      body = JSON.parse(raw);
    } catch {
      throw new TsetmcError(
        "invalid_response",
        `TSETMC returned a non-JSON response (HTTP ${response.status}). The public API may have changed; try again later.`,
        response.status,
      );
    }

    const retrievedAt = new Date().toISOString();
    remember(url, body, retrievedAt);
    return { body, retrievedAt };
  }

  throw new TsetmcError(
    "server_error",
    "TSETMC did not return a usable response after retries. Try again in a minute.",
  );
}

async function mapWithConcurrency<T, R>(
  items: T[],
  limit: number,
  mapper: (item: T) => Promise<R>,
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let next = 0;

  async function worker(): Promise<void> {
    while (true) {
      const index = next;
      next += 1;
      if (index >= items.length) return;
      const item = items[index];
      if (item === undefined) continue;
      results[index] = await mapper(item);
    }
  }

  const workers = Array.from({ length: Math.min(limit, items.length) }, () => worker());
  await Promise.all(workers);
  return results;
}

function normalize(value: string): string {
  return value
    .replace(/ي/g, "ی")
    .replace(/ك/g, "ک")
    .replace(/‌/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

interface RawSearchResult {
  symbols: SymbolSummary[];
  source: string;
  retrievedAt: string;
}

async function fetchSearch(query: string): Promise<RawSearchResult> {
  const source = searchEndpoint(query);
  const { body, retrievedAt } = await requestJson(source);
  const root = record(body);
  const list = root?.instrumentSearch;
  if (!Array.isArray(list)) throw invalidShape("instrumentSearch[]");

  const symbols: SymbolSummary[] = [];
  for (const item of array(list)) {
    const entry = record(item);
    if (entry === null) continue;

    const id = text(entry.insCode);
    if (id === null) continue;

    symbols.push({
      id,
      ticker: text(entry.lVal18AFC),
      name: text(entry.lVal30),
      market: text(entry.flowTitle),
      board: text(entry.cgrValCotTitle),
      isin: text(entry.cIsin),
    });
  }

  return { symbols, source, retrievedAt };
}

function findExact(symbols: SymbolSummary[], needle: string): SymbolSummary | undefined {
  return symbols.find(
    (symbol) =>
      (symbol.ticker !== null && normalize(symbol.ticker) === needle) ||
      (symbol.name !== null && normalize(symbol.name) === needle),
  );
}

interface SearchPool extends RawSearchResult {
  queryUsed: string;
}

/**
 * TSETMC's search treats the Persian zero-width non-joiner as significant:
 * «ایران خودرو» does not match «ايران‌ خودرو». When a multi-word query has no
 * exact ticker or name match, retry with a ZWNJ before each space. The original
 * results are kept if the variant does not produce an exact match.
 */
async function searchWithFallback(query: string): Promise<SearchPool> {
  const raw = await fetchSearch(query);
  const needle = normalize(query);

  if (findExact(raw.symbols, needle) !== undefined || !query.includes(" ")) {
    return { ...raw, queryUsed: query };
  }

  const variant = query.replace(/ +/g, "‌ ");
  if (variant === query) return { ...raw, queryUsed: query };

  try {
    const alternate = await fetchSearch(variant);
    if (findExact(alternate.symbols, needle) !== undefined) {
      return { ...alternate, queryUsed: variant };
    }
  } catch {
    // The original query already succeeded; keep its results.
  }

  return { ...raw, queryUsed: query };
}

async function tryIdentity(id: string): Promise<SymbolSummary | null> {
  try {
    const { body } = await requestJson(identityEndpoint(id), {
      timeoutMs: IDENTITY_TIMEOUT_MS,
      retries: 0,
    });
    const info = record(record(body)?.instrumentIdentity);
    if (info === null) return null;

    return {
      id,
      ticker: text(info.lVal18AFC),
      name: text(info.lVal30),
      market: text(info.flowTitle),
      board: text(info.cgrValCotTitle),
      isin: text(info.cIsin),
    };
  } catch {
    return null;
  }
}

async function enrichIsin(symbols: SymbolSummary[]): Promise<SymbolSummary[]> {
  return mapWithConcurrency(symbols, 4, async (symbol) => {
    if (symbol.isin !== null) return symbol;

    const identity = await tryIdentity(symbol.id);
    if (identity === null) return symbol;

    return {
      ...symbol,
      ticker: symbol.ticker ?? identity.ticker,
      name: symbol.name ?? identity.name,
      market: symbol.market ?? identity.market,
      board: symbol.board ?? identity.board,
      isin: identity.isin ?? symbol.isin,
    };
  });
}

const INSTRUMENT_ID_PATTERN = /^\d{5,20}$/;

export function isInstrumentId(value: string): boolean {
  return INSTRUMENT_ID_PATTERN.test(value.trim());
}

export async function searchSymbols(options: {
  query: string;
  limit?: number | undefined;
}): Promise<SearchResult> {
  const query = options.query.trim();
  if (query === "") {
    throw new TsetmcError(
      "invalid_input",
      "Search query is empty. Pass a Persian ticker or name, e.g. «فولاد» or «ایران خودرو».",
    );
  }
  if (query.length > 100) {
    throw new TsetmcError(
      "invalid_input",
      "Search query is too long (more than 100 characters). Pass a ticker or a short name, e.g. «فولاد».",
    );
  }

  const limit = options.limit ?? DEFAULT_SEARCH_LIMIT;
  if (!Number.isInteger(limit) || limit < 1 || limit > MAX_SEARCH_LIMIT) {
    throw new TsetmcError(
      "invalid_input",
      `limit must be an integer from 1 to ${MAX_SEARCH_LIMIT}. The default is ${DEFAULT_SEARCH_LIMIT}.`,
    );
  }

  const pool = await searchWithFallback(query);
  const shortlist = pool.symbols.slice(0, limit);
  const symbols = await enrichIsin(shortlist);

  return {
    query,
    query_used: pool.queryUsed,
    total_matches: pool.symbols.length,
    count: symbols.length,
    symbols,
    source: pool.source,
    retrieved_at: pool.retrievedAt,
  };
}

export interface InstrumentRef {
  id: string;
  ticker: string | null;
  name: string | null;
  market: string | null;
  board: string | null;
  isin: string | null;
}

export async function resolveInstrument(input: string): Promise<InstrumentRef> {
  const value = input.trim();
  if (value === "") {
    throw new TsetmcError(
      "invalid_input",
      "Instrument is empty. Pass a Persian ticker (e.g. «فولاد») or the numeric TSETMC id (insCode).",
    );
  }

  if (isInstrumentId(value)) {
    const identity = await tryIdentity(value);
    return (
      identity ?? {
        id: value,
        ticker: null,
        name: null,
        market: null,
        board: null,
        isin: null,
      }
    );
  }

  const pool = await searchWithFallback(value);
  if (pool.symbols.length === 0) {
    throw new TsetmcError(
      "not_found",
      `No TSETMC instrument matched «${value}». Try a ticker such as «فولاد» or «خودرو», or search with tsetmc_search_symbol first.`,
    );
  }

  const picked = findExact(pool.symbols, normalize(value)) ?? pool.symbols[0];
  if (picked === undefined) {
    throw new TsetmcError(
      "not_found",
      `No TSETMC instrument matched «${value}». Search with tsetmc_search_symbol and pass the numeric id.`,
    );
  }

  if (picked.isin !== null) return picked;

  const identity = await tryIdentity(picked.id);
  if (identity === null) return picked;

  return {
    ...picked,
    ticker: picked.ticker ?? identity.ticker,
    name: picked.name ?? identity.name,
    market: picked.market ?? identity.market,
    board: picked.board ?? identity.board,
    isin: identity.isin ?? picked.isin,
  };
}

export async function getQuote(input: string): Promise<QuoteResult> {
  const instrument = await resolveInstrument(input);
  const source = quoteEndpoint(instrument.id);
  const { body, retrievedAt } = await requestJson(source);
  const info = record(record(body)?.closingPriceInfo);
  if (info === null) throw invalidShape("closingPriceInfo");

  const state = record(info.instrumentState);
  const yesterday = number(info.priceYesterday);
  const last = number(info.pDrCotVal);
  const change = last !== null && yesterday !== null ? round(last - yesterday, 4) : null;

  return {
    id: instrument.id,
    isin: instrument.isin,
    ticker: instrument.ticker,
    name: instrument.name,
    market: instrument.market,
    last_price: last,
    close: number(info.pClosing),
    open: number(info.priceFirst),
    high: number(info.priceMax),
    low: number(info.priceMin),
    yesterday_close: yesterday,
    change,
    change_percent: percentChange(change, yesterday),
    volume: number(info.qTotTran5J),
    value: number(info.qTotCap),
    trades: number(info.zTotTran),
    date: dateFromDEven(number(info.dEven)),
    time: timeFromHEven(number(info.hEven)),
    market_state: text(state?.cEtavalTitle),
    market_state_code: text(state?.cEtaval),
    under_supervision:
      typeof state?.underSupervision === "number" ? state.underSupervision === 1 : null,
    currency: "IRR",
    source,
    retrieved_at: retrievedAt,
  };
}

export async function getHistory(input: string, daysInput?: number): Promise<HistoryResult> {
  const days = daysInput ?? DEFAULT_HISTORY_DAYS;
  if (!Number.isInteger(days) || days < 1 || days > MAX_HISTORY_DAYS) {
    throw new TsetmcError(
      "invalid_input",
      `days must be an integer from 1 to ${MAX_HISTORY_DAYS}. The default is ${DEFAULT_HISTORY_DAYS} trading days.`,
    );
  }

  const instrument = await resolveInstrument(input);
  const source = historyEndpoint(instrument.id, days);
  const { body, retrievedAt } = await requestJson(source);
  const list = record(body)?.closingPriceDaily;
  if (!Array.isArray(list)) throw invalidShape("closingPriceDaily[]");

  const rows: HistoryRow[] = [];
  for (const item of array(list)) {
    const entry = record(item);
    if (entry === null) continue;

    const date = dateFromDEven(number(entry.dEven));
    if (date === null) continue;

    const yesterday = number(entry.priceYesterday);
    const change = number(entry.priceChange);

    rows.push({
      date,
      time: timeFromHEven(number(entry.hEven)),
      open: number(entry.priceFirst),
      high: number(entry.priceMax),
      low: number(entry.priceMin),
      close: number(entry.pClosing),
      last: number(entry.pDrCotVal),
      yesterday_close: yesterday,
      change,
      change_percent: percentChange(change, yesterday),
      volume: number(entry.qTotTran5J),
      value: number(entry.qTotCap),
      trades: number(entry.zTotTran),
    });
  }

  return {
    id: instrument.id,
    isin: instrument.isin,
    ticker: instrument.ticker,
    name: instrument.name,
    market: instrument.market,
    requested_rows: days,
    count: rows.length,
    order: "newest_first",
    rows,
    currency: "IRR",
    source,
    retrieved_at: retrievedAt,
  };
}

interface OverviewFeed {
  market_code: number;
  market: string;
}

const OVERVIEW_FEEDS: OverviewFeed[] = [
  { market_code: 1, market: "بورس" },
  { market_code: 2, market: "فرابورس" },
];

function mapOverview(feed: OverviewFeed, body: unknown): MarketSnapshot {
  const info = record(record(body)?.marketOverview);
  if (info === null) throw invalidShape("marketOverview");

  const indexLast = number(info.indexLastValue);
  const indexChange = number(info.indexChange);
  const previous =
    indexLast !== null && indexChange !== null ? round(indexLast - indexChange, 4) : null;
  const equalWeighted = positiveOrNull(info.indexEqualWeightedLastValue);

  return {
    market_code: feed.market_code,
    market: feed.market,
    index_last_value: indexLast,
    index_change: indexChange,
    index_change_percent: percentChange(indexChange, previous),
    equal_weighted_index: equalWeighted,
    equal_weighted_change: equalWeighted === null ? null : number(info.indexEqualWeightedChange),
    trades: number(info.marketActivityZTotTran),
    value: number(info.marketActivityQTotCap),
    volume: number(info.marketActivityQTotTran),
    market_value: number(info.marketValue),
    base_market_value: positiveOrNull(info.marketValueBase),
    date: dateFromDEven(number(info.marketActivityDEven)),
    time: timeFromHEven(number(info.marketActivityHEven)),
    market_state: text(info.marketStateTitle),
    market_state_code: text(info.marketState),
  };
}

export async function getMarketOverview(): Promise<MarketOverviewResult> {
  const settled = await Promise.allSettled(
    OVERVIEW_FEEDS.map(async (feed) => {
      const source = marketOverviewEndpoint(feed.market_code);
      const { body, retrievedAt } = await requestJson(source);
      return { feed, source, snapshot: mapOverview(feed, body), retrievedAt };
    }),
  );

  const markets: MarketSnapshot[] = [];
  const unavailable: Array<{ market_code: number; market: string; error: string }> = [];
  const sources: string[] = [];
  let retrievedAt = "";
  let firstError: unknown;

  settled.forEach((result, index) => {
    const feed = OVERVIEW_FEEDS[index];
    if (feed === undefined) return;

    if (result.status === "fulfilled") {
      markets.push(result.value.snapshot);
      sources.push(result.value.source);
      if (result.value.retrievedAt > retrievedAt) retrievedAt = result.value.retrievedAt;
      return;
    }

    if (firstError === undefined) firstError = result.reason;
    unavailable.push({
      market_code: feed.market_code,
      market: feed.market,
      error:
        result.reason instanceof TsetmcError
          ? result.reason.message
          : "TSETMC's market overview request failed. Try again in a minute.",
    });
  });

  if (markets.length === 0) {
    if (firstError instanceof TsetmcError) throw firstError;
    throw new TsetmcError(
      "network_error",
      "Could not load TSETMC's market overview. Check the network connection and try again.",
    );
  }

  return {
    markets,
    unavailable,
    source: sources[0] ?? MARKET_OVERVIEW_ENDPOINT,
    sources,
    retrieved_at: retrievedAt,
  };
}
