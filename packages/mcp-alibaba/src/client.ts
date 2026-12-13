import { findCityAlias, hotelSearchKeyword, normalizeCityCode } from "./constants.js";
import {
  dateTimeInfo,
  epochSeconds,
  parseTravelDate,
  type CalendarDate,
  type DateTimeInfo,
} from "./dates.js";
import { AlibabaError } from "./errors.js";

const API_BASE = "https://ws.alibaba.ir/api";
const USER_AGENT = "diyar-mcp/alibaba (+https://github.com/Kia-Karami/Diyar)";
const CACHE_TTL_MS = 60_000;
const MAX_RETRIES = 2;
const RETRY_BASE_MS = 400;
const MAX_OPTIONS = 25;
const SOURCE = "ws.alibaba.ir (unofficial public web API)";

export { AlibabaError };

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

function asObjectArray(value: unknown): JsonObject[] {
  return (asArray(value) ?? [])
    .map(asObject)
    .filter((item): item is JsonObject => item !== undefined);
}

function asString(value: unknown): string | undefined {
  return typeof value === "string" && value.length > 0 ? value : undefined;
}

function asNumber(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

function asBoolean(value: unknown): boolean {
  return value === true;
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

function cleanText(value: string): string {
  return value.replace(/\s+/g, " ").trim().slice(0, 300);
}

function extractApiMessage(data: unknown): string | undefined {
  const root = asObject(data);
  if (root === undefined) {
    return undefined;
  }
  const result = asObject(root.result);
  const error = asObject(root.error) ?? asObject(result?.error);

  const direct =
    asString(error?.message) ??
    asString(root.message) ??
    asString(result?.message) ??
    asString(result?.title) ??
    asString(root.title);
  if (direct !== undefined) {
    return cleanText(direct);
  }

  const validationList = asArray(error?.validationErrors);
  if (validationList !== undefined) {
    for (const item of validationList) {
      const validation = asObject(item);
      const message = asString(validation?.errorMessage);
      if (message !== undefined) {
        return cleanText(message);
      }
    }
  }

  const fieldErrors = asObject(result?.errors) ?? asObject(root.errors);
  if (fieldErrors !== undefined) {
    for (const [field, messages] of Object.entries(fieldErrors)) {
      const list = asArray(messages);
      const message = asString(list?.[0]) ?? asString(messages);
      if (message !== undefined) {
        return cleanText(`${field}: ${message}`);
      }
    }
  }

  const errors = asArray(root.errors);
  if (errors !== undefined) {
    const first = asObject(errors[0]);
    const message = asString(first?.message);
    if (message !== undefined) {
      return cleanText(message);
    }
  }

  return undefined;
}

async function readResponseMessage(response: Response): Promise<string | undefined> {
  try {
    const text = await response.text();
    try {
      const message = extractApiMessage(JSON.parse(text) as unknown);
      if (message !== undefined) {
        return message;
      }
    } catch {
      // Not JSON; fall through to the compact text form.
    }
    const compact = text
      .replace(/<[^>]*>/g, " ")
      .replace(/\s+/g, " ")
      .trim();
    return compact.length > 0 ? compact.slice(0, 300) : undefined;
  } catch {
    return undefined;
  }
}

function statusHint(status: number): string {
  if (status === 400) {
    return "Check the city codes, date, and passenger counts, then try again.";
  }
  if (status === 401 || status === 403) {
    return "Alibaba rejected the request. This server uses no login or token, so the endpoint may have changed.";
  }
  if (status === 404) {
    return "The endpoint or resource was not found. The public API may have changed.";
  }
  return "Try again later.";
}

interface FetchOptions {
  cache?: boolean;
}

async function fetchJson(
  path: string,
  init: RequestInit,
  options: FetchOptions = {},
): Promise<unknown> {
  const method = init.method ?? "GET";
  const bodyText = typeof init.body === "string" ? init.body : "";
  const cacheKey = `${method} ${path} ${bodyText}`;

  if (options.cache !== false) {
    const cached = cacheGet(cacheKey);
    if (cached !== undefined) {
      return cached;
    }
  }

  for (let attempt = 0; attempt <= MAX_RETRIES; attempt += 1) {
    let response: Response;
    try {
      const headers = new Headers(init.headers);
      headers.set("Accept", "application/json");
      headers.set("User-Agent", USER_AGENT);
      if (init.body !== undefined) {
        headers.set("Content-Type", "application/json");
      }
      response = await fetch(`${API_BASE}${path}`, {
        ...init,
        headers,
        signal: AbortSignal.timeout(15_000),
      });
    } catch (error: unknown) {
      const timedOut = error instanceof Error && error.name === "TimeoutError";
      throw new AlibabaError(
        timedOut
          ? "Alibaba did not respond within 15 seconds. Check your connection and try again."
          : "Could not reach Alibaba. Check your internet connection and try again.",
      );
    }

    if (response.status === 429 || response.status >= 500) {
      if (attempt < MAX_RETRIES) {
        await sleep(retryDelay(response, attempt));
        continue;
      }
      throw new AlibabaError(
        response.status === 429
          ? "Alibaba is rate-limiting requests (HTTP 429) after 3 attempts. Wait a minute and try again."
          : `Alibaba returned a server error (HTTP ${response.status}) after 3 attempts. Try again later.`,
      );
    }

    if (!response.ok) {
      const message = await readResponseMessage(response);
      const detail = message === undefined ? "" : `: ${message}`;
      throw new AlibabaError(
        `Alibaba returned HTTP ${response.status}${detail} ${statusHint(response.status)}`,
      );
    }

    let text: string;
    try {
      text = await response.text();
    } catch {
      throw new AlibabaError("The Alibaba response was cut off while reading it. Try again.");
    }

    let data: unknown;
    try {
      data = JSON.parse(text);
    } catch {
      throw new AlibabaError(
        "Alibaba returned a malformed response (invalid JSON). Try again; if it keeps happening, the public endpoint may have changed.",
      );
    }

    if (options.cache !== false) {
      cacheSet(cacheKey, data);
    }
    return data;
  }

  throw new AlibabaError("Alibaba request failed after retries. Try again later.");
}

async function getJson(path: string, options: FetchOptions = {}): Promise<unknown> {
  return fetchJson(path, { method: "GET" }, options);
}

async function postJson(path: string, body: unknown): Promise<unknown> {
  return fetchJson(path, { method: "POST", body: JSON.stringify(body) });
}

function assertSuccess(data: unknown, context: string): void {
  const root = asObject(data);
  if (root?.success === false) {
    const message = extractApiMessage(data) ?? "The request was rejected.";
    throw new AlibabaError(
      `${context} failed: ${message} Check the city, date, and passenger counts, then try again.`,
    );
  }
}

function intInRange(value: number, min: number, max: number, name: string): number {
  if (!Number.isInteger(value) || value < min || value > max) {
    throw new AlibabaError(`${name} must be a whole number between ${min} and ${max}.`);
  }
  return value;
}

function toman(rial: number | undefined): number | null {
  return rial === undefined ? null : Math.round(rial / 10);
}

function limit<T>(items: T[]): { items: T[]; total: number; truncated: boolean } {
  return {
    items: items.slice(0, MAX_OPTIONS),
    total: items.length,
    truncated: items.length > MAX_OPTIONS,
  };
}

function dateRange(date: CalendarDate): { gregorian: string; jalali: string } {
  return { gregorian: date.gregorian, jalali: date.jalali };
}

function dateTime(value: unknown): DateTimeInfo | null {
  return dateTimeInfo(asString(value)) ?? null;
}

// ---------------------------------------------------------------------------
// Flights
// ---------------------------------------------------------------------------

export interface FlightSearchInput {
  origin: string;
  destination: string;
  date: string;
  adults: number;
  children: number;
  infants: number;
}

export interface FlightOption {
  airline: string | null;
  airline_code: string | null;
  flight_number: string | null;
  departure: DateTimeInfo | null;
  arrival: DateTimeInfo | null;
  origin: string;
  destination: string;
  origin_name: string | null;
  destination_name: string | null;
  price_toman: number | null;
  total_price_toman: number | null;
  price_rial: number | null;
  cabin: string | null;
  aircraft: string | null;
  charter: boolean;
  refundable: boolean;
  seats_left: number | null;
  url: string;
}

export interface FlightSearchResult {
  source: string;
  retrieved_at: string;
  cache_ttl_seconds: number;
  query: {
    origin: string;
    destination: string;
    date: { gregorian: string; jalali: string };
    passengers: { adults: number; children: number; infants: number };
  };
  count: number;
  total_count: number;
  truncated: boolean;
  flights: FlightOption[];
  message?: string;
}

async function pollFlight(requestId: string): Promise<unknown> {
  const path = `/v1/flights/domestic/available/${encodeURIComponent(requestId)}`;
  let data = await getJson(path);
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const result = asObject(asObject(data)?.result);
    if (result?.isCompleted !== false) {
      return data;
    }
    await sleep(400);
    data = await getJson(path, { cache: false });
  }
  return data;
}

export async function searchFlights(input: FlightSearchInput): Promise<FlightSearchResult> {
  const origin = normalizeCityCode(input.origin);
  const destination = normalizeCityCode(input.destination);
  if (origin === destination) {
    throw new AlibabaError("Origin and destination must be different.");
  }

  const date = parseTravelDate(input.date);
  const adults = intInRange(input.adults, 1, 9, "Adults");
  const children = intInRange(input.children, 0, 9, "Children");
  const infants = intInRange(input.infants, 0, 9, "Infants");

  const started = await postJson("/v1/flights/domestic/available", {
    origin,
    destination,
    departureDate: date.gregorian,
    adult: adults,
    child: children,
    infant: infants,
  });
  assertSuccess(started, "Flight search");

  const requestId = asString(asObject(asObject(started)?.result)?.requestId);
  if (requestId === undefined) {
    throw new AlibabaError(
      "Alibaba did not return a flight search id. The public endpoint may have changed; try again later.",
    );
  }

  const data = await pollFlight(requestId);
  const rawFlights = asObjectArray(asObject(asObject(data)?.result)?.departing);
  const mapped = rawFlights.map((raw): FlightOption => {
    const priceAdult = asNumber(raw.priceAdult);
    const priceChild = asNumber(raw.priceChild);
    const priceInfant = asNumber(raw.priceInfant);
    const totalRial =
      priceAdult === undefined
        ? undefined
        : priceAdult * adults + (priceChild ?? 0) * children + (priceInfant ?? 0) * infants;
    return {
      airline: asString(raw.airlineName) ?? asString(raw.airlineCode) ?? null,
      airline_code: asString(raw.airlineCode) ?? null,
      flight_number: asString(raw.flightNumber) ?? null,
      departure: dateTime(raw.leaveDateTime),
      arrival: dateTime(raw.arrivalDateTime),
      origin: asString(raw.origin) ?? origin,
      destination: asString(raw.destination) ?? destination,
      origin_name: asString(raw.originName) ?? null,
      destination_name: asString(raw.destinationName) ?? null,
      price_toman: toman(priceAdult),
      total_price_toman: toman(totalRial),
      price_rial: priceAdult ?? null,
      cabin: asString(raw.classTypeName) ?? null,
      aircraft: asString(raw.aircraft) ?? null,
      charter: asBoolean(raw.isCharter),
      refundable: asBoolean(raw.isRefundable),
      seats_left: asNumber(raw.seat) ?? null,
      url: `https://www.alibaba.ir/flights/${origin}-${destination}?departing=${date.jalali}&adult=${adults}&child=${children}&infant=${infants}`,
    };
  });
  const limited = limit(mapped);

  return {
    source: SOURCE,
    retrieved_at: new Date().toISOString(),
    cache_ttl_seconds: CACHE_TTL_MS / 1000,
    query: {
      origin,
      destination,
      date: dateRange(date),
      passengers: { adults, children, infants },
    },
    count: limited.items.length,
    total_count: limited.total,
    truncated: limited.truncated,
    flights: limited.items,
    ...(limited.items.length === 0
      ? {
          message:
            "Alibaba returned no flights for this route and date. Try another date or a nearby city.",
        }
      : {}),
  };
}

// ---------------------------------------------------------------------------
// Trains
// ---------------------------------------------------------------------------

export interface TrainSearchInput {
  origin: string;
  destination: string;
  date: string;
  passengers: number;
}

export interface TrainOption {
  operator: string | null;
  train_number: number | null;
  wagon: string | null;
  departure: DateTimeInfo | null;
  arrival: DateTimeInfo | null;
  origin: string;
  destination: string;
  origin_name: string | null;
  destination_name: string | null;
  price_toman: number | null;
  full_price_toman: number | null;
  price_rial: number | null;
  seats_available: number | null;
  available: boolean;
  available_type: string | null;
  compartment: boolean;
  compartment_capacity: number | null;
  refundable: boolean;
  pre_buy: boolean;
  url: string;
}

export interface TrainSearchResult {
  source: string;
  retrieved_at: string;
  cache_ttl_seconds: number;
  query: {
    origin: string;
    destination: string;
    date: { gregorian: string; jalali: string };
    passengers: number;
  };
  count: number;
  total_count: number;
  truncated: boolean;
  trains: TrainOption[];
  message?: string;
}

export async function searchTrains(input: TrainSearchInput): Promise<TrainSearchResult> {
  const origin = normalizeCityCode(input.origin);
  const destination = normalizeCityCode(input.destination);
  if (origin === destination) {
    throw new AlibabaError("Origin and destination must be different.");
  }

  const date = parseTravelDate(input.date);
  const passengers = intInRange(input.passengers, 1, 10, "Passengers");

  const started = await postJson("/v2/train/available", {
    origin,
    destination,
    departureDate: date.gregorian,
    passengerCount: passengers,
    isExclusiveCompartment: false,
    ticketType: "Family",
  });
  assertSuccess(started, "Train search");

  const requestId = asString(asObject(asObject(started)?.result)?.requestId);
  if (requestId === undefined) {
    throw new AlibabaError(
      "Alibaba did not return a train search id. The public endpoint may have changed; try again later.",
    );
  }

  const data = await getJson(`/v2/train/available/${encodeURIComponent(requestId)}`);
  assertSuccess(data, "Train search");
  const result = asObject(asObject(data)?.result);
  const departing = asObjectArray(result?.departing).map((raw) => ({ raw, preBuy: false }));
  const preBuy = asObjectArray(result?.departingPreBuy).map((raw) => ({ raw, preBuy: true }));

  const mapped = [...departing, ...preBuy].map(({ raw, preBuy: isPreBuy }): TrainOption => {
    const seat = asNumber(raw.seat);
    const compartment = asBoolean(raw.isCompartment);
    const availableType = asString(raw.availableType) ?? null;
    const available =
      availableType !== "SoldOut" && (compartment || (seat !== undefined && seat > 0));
    const cost = asNumber(raw.cost);
    return {
      operator: asString(raw.companyName) ?? null,
      train_number: asNumber(raw.trainNumber) ?? null,
      wagon: asString(raw.wagonName) ?? null,
      departure: dateTime(raw.departureDateTime),
      arrival: dateTime(raw.arrivalDateTime),
      origin: asString(raw.originCode) ?? origin,
      destination: asString(raw.destinationCode) ?? destination,
      origin_name: asString(raw.originName) ?? null,
      destination_name: asString(raw.destinationName) ?? null,
      price_toman: toman(cost),
      full_price_toman: toman(asNumber(raw.fullPrice)),
      price_rial: cost ?? null,
      seats_available: seat ?? null,
      available,
      available_type: availableType,
      compartment,
      compartment_capacity: asNumber(raw.compartmentCapacity) ?? null,
      refundable: raw.nonRefundable !== true,
      pre_buy: isPreBuy,
      url: `https://www.alibaba.ir/train/${origin}-${destination}?departing=${date.jalali}&adult=${passengers}&child=0&infant=0`,
    };
  });
  const limited = limit(mapped);

  return {
    source: SOURCE,
    retrieved_at: new Date().toISOString(),
    cache_ttl_seconds: CACHE_TTL_MS / 1000,
    query: {
      origin,
      destination,
      date: dateRange(date),
      passengers,
    },
    count: limited.items.length,
    total_count: limited.total,
    truncated: limited.truncated,
    trains: limited.items,
    ...(limited.items.length === 0
      ? {
          message:
            "Alibaba returned no trains for this route and date. Try another date or a nearby city.",
        }
      : {}),
  };
}

// ---------------------------------------------------------------------------
// Buses
// ---------------------------------------------------------------------------

export interface BusSearchInput {
  origin: string;
  destination: string;
  date: string;
  passengers: number;
}

export interface BusOption {
  company: string | null;
  bus_type: string | null;
  departure: DateTimeInfo | null;
  origin: string | null;
  destination: string | null;
  origin_terminal: string | null;
  destination_terminal: string | null;
  price_toman: number | null;
  price_rial: number | null;
  seats_available: number | null;
  refundable: boolean;
  url: string;
}

export interface BusSearchResult {
  source: string;
  retrieved_at: string;
  cache_ttl_seconds: number;
  query: {
    origin: string;
    destination: string;
    date: { gregorian: string; jalali: string };
    passengers: number;
  };
  availability: string;
  count: number;
  total_count: number;
  truncated: boolean;
  buses: BusOption[];
  message?: string;
}

interface BusCityCodes {
  /** Numeric domain code used by the bus availability endpoint. */
  domainCode: string;
  /** Three-letter code (or the raw numeric code) used in the public URL. */
  routeCode: string;
}

async function resolveBusCityCode(input: string): Promise<BusCityCodes> {
  const trimmed = input.trim();
  if (/^\d{6,10}$/.test(trimmed)) {
    return { domainCode: trimmed, routeCode: trimmed };
  }

  const routeCode = normalizeCityCode(trimmed);
  const filter = encodeURIComponent(`q={ct:'${routeCode}'}`);
  const data = await getJson(`/v1/bus/stations?filter=${filter}`);
  const stations = asObjectArray(asObject(asObject(data)?.result)?.items);
  const city =
    stations.find((station) => station.parentId === null || station.parentId === undefined) ??
    stations[0];
  const domainCode = asString(city?.domainCode);
  if (domainCode === undefined) {
    throw new AlibabaError(
      `No bus station found for "${input}". Use a city code such as THR (Tehran) or MHD (Mashhad).`,
    );
  }
  return { domainCode, routeCode };
}

function busDeparture(raw: JsonObject): DateTimeInfo | null {
  const direct = dateTime(raw.departureDateTime);
  if (direct !== null) {
    return direct;
  }
  const dateText = asString(raw.departureDate);
  const time = asString(raw.departureTime);
  if (dateText === undefined || time === undefined) {
    return null;
  }
  try {
    const date = parseTravelDate(dateText);
    return { gregorian: date.gregorian, jalali: date.jalali, time };
  } catch {
    return null;
  }
}

export async function searchBuses(input: BusSearchInput): Promise<BusSearchResult> {
  const originCodes = await resolveBusCityCode(input.origin);
  const destinationCodes = await resolveBusCityCode(input.destination);
  if (originCodes.domainCode === destinationCodes.domainCode) {
    throw new AlibabaError("Origin and destination must be different.");
  }

  const date = parseTravelDate(input.date);
  const passengers = intInRange(input.passengers, 1, 10, "Passengers");
  const origin = originCodes.routeCode;
  const destination = destinationCodes.routeCode;

  const params = new URLSearchParams({
    orginCityCode: originCodes.domainCode,
    destinationCityCode: destinationCodes.domainCode,
    requestDate: date.gregorian,
    passengerCount: String(passengers),
    serviceType: "Bus",
  });
  const data = await getJson(`/v2/bus/available?${params.toString()}`);
  assertSuccess(data, "Bus search");
  const result = asObject(asObject(data)?.result);
  const availability = asString(result?.routeAvailability) ?? "Unknown";
  const rawBuses = asObjectArray(result?.availableList);

  const mapped = rawBuses.map((raw): BusOption => {
    const price = asNumber(raw.price);
    return {
      company: asString(raw.companyName) ?? null,
      bus_type: asString(raw.busType) ?? null,
      departure: busDeparture(raw),
      origin: asString(raw.orginCityName) ?? null,
      destination: asString(raw.destinationCityName) ?? null,
      origin_terminal: asString(raw.orginTerminal) ?? null,
      destination_terminal: asString(raw.destinationTerminal) ?? null,
      price_toman: toman(price),
      price_rial: price ?? null,
      seats_available: asNumber(raw.availableSeats) ?? null,
      refundable: asBoolean(raw.isRefundable),
      url: `https://www.alibaba.ir/bus/${origin}-${destination}?departing=${date.jalali}`,
    };
  });
  const limited = limit(mapped);

  const messages: string[] = [];
  if (availability !== "Available") {
    messages.push(`Alibaba reports route availability: ${availability}.`);
  }
  if (limited.items.length === 0) {
    messages.push("No bus options were returned for this route and date.");
  }

  return {
    source: SOURCE,
    retrieved_at: new Date().toISOString(),
    cache_ttl_seconds: CACHE_TTL_MS / 1000,
    query: {
      origin,
      destination,
      date: dateRange(date),
      passengers,
    },
    availability,
    count: limited.items.length,
    total_count: limited.total,
    truncated: limited.truncated,
    buses: limited.items,
    ...(messages.length > 0 ? { message: messages.join(" ") } : {}),
  };
}

// ---------------------------------------------------------------------------
// Hotels
// ---------------------------------------------------------------------------

export interface HotelSearchInput {
  city: string;
  check_in: string;
  check_out: string;
  guests: number;
}

export interface HotelOption {
  name: string | null;
  name_en: string | null;
  type: string;
  stars: number;
  price_toman: number | null;
  total_price_toman: number | null;
  price_rial: number | null;
  location: {
    city: string | null;
    province: string | null;
    latitude: number | null;
    longitude: number | null;
  };
  rating: { score: number | null; count: number | null };
  instant: boolean;
  min_nights: number | null;
  verified: boolean;
  url: string | null;
}

export interface HotelSearchResult {
  source: string;
  retrieved_at: string;
  cache_ttl_seconds: number;
  query: {
    city: string;
    destination: string;
    check_in: { gregorian: string; jalali: string };
    check_out: { gregorian: string; jalali: string };
    guests: number;
  };
  count: number;
  total_count: number;
  truncated: boolean;
  hotels: HotelOption[];
  message?: string;
}

async function resolveHotelDestination(
  input: string,
): Promise<{ destination: string; title?: string }> {
  const trimmed = input.trim();
  if (/^(city|province|stays|landing)-[a-z0-9-]+$/i.test(trimmed)) {
    return { destination: trimmed.toLowerCase() };
  }

  const keyword = hotelSearchKeyword(trimmed);
  const data = await getJson(
    `/v2/accommodation/Available/Suggestions?Keyword=${encodeURIComponent(keyword)}`,
  );
  const suggestions = asObjectArray(asObject(asObject(data)?.result)?.suggestions);
  const chosen =
    suggestions.find((item) => typeof item.url === "string" && item.url.startsWith("city-")) ??
    suggestions.find(
      (item) =>
        typeof item.url === "string" &&
        (item.url.startsWith("province-") || item.url.startsWith("stays-")),
    );
  const destination = asString(chosen?.url);
  if (destination !== undefined) {
    return { destination, title: asString(chosen?.title) };
  }

  if (/^[A-Za-z][A-Za-z\s-]*$/.test(trimmed)) {
    const slug = (findCityAlias(trimmed)?.en ?? trimmed)
      .toLowerCase()
      .trim()
      .replace(/\s+/g, "-")
      .replace(/[^a-z0-9-]/g, "");
    if (slug.length > 0) {
      return { destination: `city-${slug}` };
    }
  }

  throw new AlibabaError(
    `No hotel destination found for "${input}". Use a Persian or English city name such as تهران or Tehran.`,
  );
}

export async function searchHotels(input: HotelSearchInput): Promise<HotelSearchResult> {
  const checkIn = parseTravelDate(input.check_in);
  const checkOut = parseTravelDate(input.check_out);
  if (checkOut.jdn <= checkIn.jdn) {
    throw new AlibabaError("Check-out must be after check-in.");
  }
  const guests = intInRange(input.guests, 1, 16, "Guests");
  const destination = await resolveHotelDestination(input.city);

  const data = await postJson("/v2/accommodation/Available/Search", {
    pageSize: 30,
    destination: destination.destination,
    location: destination.destination,
    date: {
      startTime: { seconds: epochSeconds(checkIn), nanos: 0 },
      endTime: { seconds: epochSeconds(checkOut), nanos: 0 },
    },
    filters: {
      guarantees: false,
      sort: "price",
      sortDirection: false,
      platform: "desktop",
    },
    pageNumber: 1,
  });
  assertSuccess(data, "Hotel search");
  const result = asObject(asObject(data)?.result);
  const rawHotels = asObjectArray(result?.items);
  const total = asNumber(result?.total) ?? rawHotels.length;

  const mapped = rawHotels.map((raw): HotelOption => {
    const location = asObject(raw.location);
    const geo = asObject(location?.geo);
    const rating = asObject(raw.rateReview);
    const price = asObject(raw.price);
    const nameEnRaw = asString(raw.nameEn);
    const nameEn =
      nameEnRaw !== undefined && !/^\d{4}-\d{2}-\d{2}T/.test(nameEnRaw) ? nameEnRaw : null;
    const type = asString(raw.type) ?? asString(raw.kind) ?? "accommodation";
    const code = asNumber(raw.code) ?? asString(raw.code);
    const mainPrice = asNumber(raw.minPrice);
    return {
      name: asString(raw.name) ?? null,
      name_en: nameEn,
      type,
      stars: asNumber(raw.star) ?? 0,
      price_toman: toman(mainPrice),
      total_price_toman: toman(asNumber(price?.totalPrice)),
      price_rial: mainPrice ?? null,
      location: {
        city: asString(location?.city) ?? null,
        province: asString(location?.province) ?? null,
        latitude: asNumber(geo?.latitude) ?? null,
        longitude: asNumber(geo?.longitude) ?? null,
      },
      rating: {
        score: asNumber(rating?.score) ?? null,
        count: asNumber(rating?.count) ?? null,
      },
      instant: asBoolean(raw.isInstant),
      min_nights: asNumber(raw.minNight) ?? null,
      verified: asBoolean(raw.verified),
      url:
        code === undefined
          ? null
          : `https://www.alibaba.ir/accommodation/${type}-${String(code)}?checkin=${checkIn.jalali}&checkout=${checkOut.jalali}&count=${guests}&city=${encodeURIComponent(destination.destination)}`,
    };
  });
  const limited = limit(mapped);

  return {
    source: SOURCE,
    retrieved_at: new Date().toISOString(),
    cache_ttl_seconds: CACHE_TTL_MS / 1000,
    query: {
      city: input.city,
      destination: destination.destination,
      check_in: dateRange(checkIn),
      check_out: dateRange(checkOut),
      guests,
    },
    count: limited.items.length,
    total_count: total,
    truncated: limited.truncated,
    hotels: limited.items,
    ...(limited.items.length === 0
      ? {
          message: `Alibaba returned no hotels for ${destination.title ?? input.city} and these dates. Try another date or city.`,
        }
      : {}),
  };
}
