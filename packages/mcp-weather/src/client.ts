/**
 * HTTP client for the official Open-Meteo APIs (https://open-meteo.com/).
 *
 * Rules:
 * - native fetch only, no dependencies
 * - 15 s timeout, retry 429 and 5xx twice with backoff
 * - successful GET responses cached in memory for 10 minutes
 * - values are Celsius, km/h, mm; times are Asia/Tehran; dates also in Jalali
 */

import { findCity, suggestCities } from "./cities.js";
import { europeanAqi, usAqi, weatherCondition } from "./codes.js";
import type { WeatherCondition } from "./codes.js";
import { isoDateToJalali, weekdayForIsoDate } from "./jalali.js";

export const FORECAST_ENDPOINT = "https://api.open-meteo.com/v1/forecast";
export const AIR_QUALITY_ENDPOINT = "https://air-quality-api.open-meteo.com/v1/air-quality";
export const TIMEZONE = "Asia/Tehran";

const USER_AGENT = "diyar-mcp/weather (+https://github.com/Kia-Karami/Diyar)";
const REQUEST_TIMEOUT_MS = 15_000;
const MAX_RETRIES = 2;
const RETRY_BASE_DELAY_MS = 400;
const MAX_RETRY_DELAY_MS = 5_000;

/** Read-only GET responses are cached in memory for ten minutes. */
export const CACHE_TTL_MS = 10 * 60_000;
const CACHE_MAX_ENTRIES = 200;

const CURRENT_FIELDS = [
  "temperature_2m",
  "relative_humidity_2m",
  "apparent_temperature",
  "is_day",
  "precipitation",
  "weather_code",
  "wind_speed_10m",
  "wind_direction_10m",
].join(",");

const DAILY_FIELDS = [
  "weather_code",
  "temperature_2m_max",
  "temperature_2m_min",
  "apparent_temperature_max",
  "apparent_temperature_min",
  "sunrise",
  "sunset",
  "precipitation_sum",
  "precipitation_probability_max",
  "wind_speed_10m_max",
  "wind_gusts_10m_max",
].join(",");

const AIR_QUALITY_FIELDS = [
  "pm10",
  "pm2_5",
  "carbon_monoxide",
  "nitrogen_dioxide",
  "sulphur_dioxide",
  "ozone",
  "us_aqi",
  "european_aqi",
].join(",");

export type WeatherErrorCode =
  | "invalid_input"
  | "unknown_city"
  | "rate_limited"
  | "server_error"
  | "http_error"
  | "invalid_response"
  | "network_error";

export class WeatherError extends Error {
  readonly code: WeatherErrorCode;
  readonly status: number | undefined;

  constructor(code: WeatherErrorCode, message: string, status?: number) {
    super(message);
    this.name = "WeatherError";
    this.code = code;
    this.status = status;
  }
}

export interface LocationInput {
  city?: string | undefined;
  latitude?: number | undefined;
  longitude?: number | undefined;
}

export interface ResolvedLocation {
  name: string | null;
  name_fa: string | null;
  latitude: number;
  longitude: number;
  timezone: string;
}

export interface CurrentValues {
  time: string;
  date: string;
  jalali_date: string | null;
  temperature_c: number | null;
  apparent_temperature_c: number | null;
  relative_humidity_percent: number | null;
  precipitation_mm: number | null;
  weather: WeatherCondition;
  wind_speed_kmh: number | null;
  wind_direction_deg: number | null;
  is_day: boolean | null;
}

export interface CurrentWeatherResult {
  location: ResolvedLocation;
  current: CurrentValues;
  units: Record<string, string>;
  source: string;
  retrieved_at: string;
}

export interface ForecastDay {
  date: string;
  jalali_date: string | null;
  weekday: string | null;
  weekday_fa: string | null;
  weather: WeatherCondition;
  temperature_max_c: number | null;
  temperature_min_c: number | null;
  apparent_temperature_max_c: number | null;
  apparent_temperature_min_c: number | null;
  precipitation_sum_mm: number | null;
  precipitation_probability_max_percent: number | null;
  wind_speed_max_kmh: number | null;
  wind_gusts_max_kmh: number | null;
  sunrise: string | null;
  sunset: string | null;
}

export interface ForecastResult {
  location: ResolvedLocation;
  days: number;
  forecast: ForecastDay[];
  units: Record<string, string>;
  source: string;
  retrieved_at: string;
}

export interface AirQualityValues {
  time: string;
  date: string;
  jalali_date: string | null;
  pm10_ug_m3: number | null;
  pm2_5_ug_m3: number | null;
  carbon_monoxide_ug_m3: number | null;
  nitrogen_dioxide_ug_m3: number | null;
  sulphur_dioxide_ug_m3: number | null;
  ozone_ug_m3: number | null;
  us_aqi: number | null;
  us_aqi_category: string | null;
  us_aqi_category_fa: string | null;
  european_aqi: number | null;
  european_aqi_category: string | null;
  european_aqi_category_fa: string | null;
}

export interface AirQualityResult {
  location: ResolvedLocation;
  current: AirQualityValues;
  units: Record<string, string>;
  source: string;
  retrieved_at: string;
}

export interface ForecastOptions extends LocationInput {
  days?: number | undefined;
}

const CURRENT_UNITS: Record<string, string> = {
  temperature_c: "°C",
  apparent_temperature_c: "°C",
  relative_humidity_percent: "%",
  precipitation_mm: "mm",
  wind_speed_kmh: "km/h",
  wind_direction_deg: "degrees",
};

const FORECAST_UNITS: Record<string, string> = {
  temperature_max_c: "°C",
  temperature_min_c: "°C",
  apparent_temperature_max_c: "°C",
  apparent_temperature_min_c: "°C",
  precipitation_sum_mm: "mm",
  precipitation_probability_max_percent: "%",
  wind_speed_max_kmh: "km/h",
  wind_gusts_max_kmh: "km/h",
};

const AIR_QUALITY_UNITS: Record<string, string> = {
  pm10_ug_m3: "µg/m³",
  pm2_5_ug_m3: "µg/m³",
  carbon_monoxide_ug_m3: "µg/m³",
  nitrogen_dioxide_ug_m3: "µg/m³",
  sulphur_dioxide_ug_m3: "µg/m³",
  ozone_ug_m3: "µg/m³",
  us_aqi: "index",
  european_aqi: "index",
};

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

function numberAt(value: unknown, index: number): number | null {
  return number(array(value)[index]);
}

function booleanOrNull(value: unknown): boolean | null {
  if (value === 1 || value === true) return true;
  if (value === 0 || value === false) return false;
  return null;
}

function invalidInput(message: string): WeatherError {
  return new WeatherError("invalid_input", message);
}

function unknownCity(query: string): WeatherError {
  const suggestions = suggestCities(query, 5)
    .map((city) => `${city.name} (${city.name_fa})`)
    .join(", ");

  const hint = suggestions === "" ? "" : ` Closest supported cities: ${suggestions}.`;

  return new WeatherError(
    "unknown_city",
    `No supported city matches «${query}».${hint} Pass latitude and longitude for any other place, for example {"latitude": 35.6892, "longitude": 51.389}, or use a supported city such as Tehran (تهران) or Isfahan (اصفهان).`,
  );
}

/** Validate the input and resolve it to coordinates and a display name. */
export function resolveLocation(input: LocationInput): ResolvedLocation {
  const query = input.city?.trim();
  if (query !== undefined && query !== "") {
    const city = findCity(query);
    if (city === null) throw unknownCity(query);

    return {
      name: city.name,
      name_fa: city.name_fa,
      latitude: city.latitude,
      longitude: city.longitude,
      timezone: TIMEZONE,
    };
  }

  const { latitude, longitude } = input;
  if (latitude === undefined || longitude === undefined) {
    throw invalidInput(
      'Pass a city name (for example «تهران» or Tehran) or both latitude and longitude. Example: {city: "Tehran"} or {latitude: 35.6892, longitude: 51.389}.',
    );
  }

  if (!Number.isFinite(latitude) || latitude < -90 || latitude > 90) {
    throw invalidInput("latitude must be a number from -90 to 90, for example 35.6892.");
  }
  if (!Number.isFinite(longitude) || longitude < -180 || longitude > 180) {
    throw invalidInput("longitude must be a number from -180 to 180, for example 51.389.");
  }

  return {
    name: null,
    name_fa: null,
    latitude,
    longitude,
    timezone: TIMEZONE,
  };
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

function apiDetail(raw: string): string {
  const trimmed = raw.trim();
  if (trimmed === "") return "";

  try {
    const body = JSON.parse(trimmed);
    const reason = text(get(body, "reason")) ?? text(get(body, "error"));
    if (reason !== null) return ` Open-Meteo said: ${reason}`;
  } catch {
    // Not JSON; fall through to the raw text.
  }

  return ` Open-Meteo said: ${trimmed.slice(0, 300)}`;
}

function statusError(status: number, raw = ""): WeatherError {
  const detail = apiDetail(raw);

  if (status === 400) {
    return new WeatherError(
      "http_error",
      `Open-Meteo rejected the request as invalid (HTTP 400).${detail} Check latitude and longitude, then try again.`,
      400,
    );
  }
  if (status === 404) {
    return new WeatherError(
      "http_error",
      `Open-Meteo endpoint not found (HTTP 404).${detail} The API may have changed; report this to the Diyar maintainers.`,
      404,
    );
  }
  if (status === 429) {
    return new WeatherError(
      "rate_limited",
      `Open-Meteo rate limit reached (HTTP 429).${detail} Wait about a minute, then retry.`,
      429,
    );
  }
  if (status >= 500) {
    return new WeatherError(
      "server_error",
      `Open-Meteo returned a server error (HTTP ${status}) after retries.${detail} Try again in a minute.`,
      status,
    );
  }
  return new WeatherError(
    "http_error",
    `Open-Meteo returned HTTP ${status}.${detail} Try again; if it persists, the API may have changed.`,
    status,
  );
}

async function fetchWithRetry(url: string): Promise<Response> {
  const headers: Record<string, string> = {
    Accept: "application/json",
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
      throw new WeatherError(
        "network_error",
        "Could not reach Open-Meteo. Check the network connection, then try again.",
      );
    }

    const retryable = response.status === 429 || response.status >= 500;
    if (!retryable) return response;

    if (attempt === MAX_RETRIES) {
      throw statusError(response.status, await response.text());
    }

    const wait =
      retryAfterMs(response.headers.get("retry-after")) ??
      Math.min(RETRY_BASE_DELAY_MS * 2 ** attempt, MAX_RETRY_DELAY_MS);
    await sleep(wait);
  }

  throw new WeatherError(
    "server_error",
    "Open-Meteo did not return a usable response after retries. Try again in a minute.",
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
  if (!response.ok) throw statusError(response.status, await response.text());

  const raw = await response.text();
  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    throw new WeatherError(
      "invalid_response",
      `Open-Meteo returned a non-JSON response (HTTP ${response.status}). The API may be temporarily unavailable; try again later.`,
      response.status,
    );
  }

  if (record(body) === null) {
    throw new WeatherError(
      "invalid_response",
      "Open-Meteo returned an unexpected response shape. Try again; if it persists, the API may have changed.",
      response.status,
    );
  }

  const retrievedAt = new Date().toISOString();
  remember(url, body, retrievedAt);
  return { body, retrievedAt };
}

function buildForecastUrl(
  location: ResolvedLocation,
  options: { current?: boolean; days?: number },
): string {
  const params = new URLSearchParams({
    latitude: String(location.latitude),
    longitude: String(location.longitude),
    timezone: TIMEZONE,
    temperature_unit: "celsius",
    wind_speed_unit: "kmh",
    precipitation_unit: "mm",
  });

  if (options.current === true) params.set("current", CURRENT_FIELDS);
  if (options.days !== undefined) {
    params.set("daily", DAILY_FIELDS);
    params.set("forecast_days", String(options.days));
  }

  return `${FORECAST_ENDPOINT}?${params.toString()}`;
}

function buildAirQualityUrl(location: ResolvedLocation): string {
  const params = new URLSearchParams({
    latitude: String(location.latitude),
    longitude: String(location.longitude),
    timezone: TIMEZONE,
    current: AIR_QUALITY_FIELDS,
  });
  return `${AIR_QUALITY_ENDPOINT}?${params.toString()}`;
}

function invalidShape(field: string): WeatherError {
  return new WeatherError(
    "invalid_response",
    `Open-Meteo returned an unexpected response (missing ${field}). Try again; if it persists, the API may have changed.`,
  );
}

function currentValues(body: unknown): CurrentValues {
  const current = record(get(body, "current"));
  if (current === null) throw invalidShape("current");

  const time = text(current.time);
  if (time === null) throw invalidShape("current.time");

  return {
    time,
    date: time.slice(0, 10),
    jalali_date: isoDateToJalali(time),
    temperature_c: number(current.temperature_2m),
    apparent_temperature_c: number(current.apparent_temperature),
    relative_humidity_percent: number(current.relative_humidity_2m),
    precipitation_mm: number(current.precipitation),
    weather: weatherCondition(number(current.weather_code)),
    wind_speed_kmh: number(current.wind_speed_10m),
    wind_direction_deg: number(current.wind_direction_10m),
    is_day: booleanOrNull(current.is_day),
  };
}

function forecastDays(body: unknown, requestedDays: number): ForecastDay[] {
  const daily = record(get(body, "daily"));
  if (daily === null) throw invalidShape("daily");

  const times = array(daily.time);
  if (times.length === 0) throw invalidShape("daily.time");

  const days: ForecastDay[] = [];
  const count = Math.min(requestedDays, times.length);

  for (let index = 0; index < count; index += 1) {
    const time = text(times[index]);
    if (time === null) continue;

    const date = time.slice(0, 10);
    const weekday = weekdayForIsoDate(date);
    days.push({
      date,
      jalali_date: isoDateToJalali(date),
      weekday: weekday.en,
      weekday_fa: weekday.fa,
      weather: weatherCondition(numberAt(daily.weather_code, index)),
      temperature_max_c: numberAt(daily.temperature_2m_max, index),
      temperature_min_c: numberAt(daily.temperature_2m_min, index),
      apparent_temperature_max_c: numberAt(daily.apparent_temperature_max, index),
      apparent_temperature_min_c: numberAt(daily.apparent_temperature_min, index),
      precipitation_sum_mm: numberAt(daily.precipitation_sum, index),
      precipitation_probability_max_percent: numberAt(daily.precipitation_probability_max, index),
      wind_speed_max_kmh: numberAt(daily.wind_speed_10m_max, index),
      wind_gusts_max_kmh: numberAt(daily.wind_gusts_10m_max, index),
      sunrise: text(array(daily.sunrise)[index]),
      sunset: text(array(daily.sunset)[index]),
    });
  }

  if (days.length === 0) throw invalidShape("daily.time");
  return days;
}

function airQualityValues(body: unknown): AirQualityValues {
  const current = record(get(body, "current"));
  if (current === null) throw invalidShape("current");

  const time = text(current.time);
  if (time === null) throw invalidShape("current.time");

  const us = usAqi(number(current.us_aqi));
  const european = europeanAqi(number(current.european_aqi));

  return {
    time,
    date: time.slice(0, 10),
    jalali_date: isoDateToJalali(time),
    pm10_ug_m3: number(current.pm10),
    pm2_5_ug_m3: number(current.pm2_5),
    carbon_monoxide_ug_m3: number(current.carbon_monoxide),
    nitrogen_dioxide_ug_m3: number(current.nitrogen_dioxide),
    sulphur_dioxide_ug_m3: number(current.sulphur_dioxide),
    ozone_ug_m3: number(current.ozone),
    us_aqi: us.value,
    us_aqi_category: us.category,
    us_aqi_category_fa: us.category_fa,
    european_aqi: european.value,
    european_aqi_category: european.category,
    european_aqi_category_fa: european.category_fa,
  };
}

export async function getCurrentWeather(input: LocationInput): Promise<CurrentWeatherResult> {
  const location = resolveLocation(input);
  const { body, retrievedAt } = await requestJson(buildForecastUrl(location, { current: true }));

  return {
    location,
    current: currentValues(body),
    units: CURRENT_UNITS,
    source: FORECAST_ENDPOINT,
    retrieved_at: retrievedAt,
  };
}

export async function getForecast(options: ForecastOptions): Promise<ForecastResult> {
  const location = resolveLocation(options);
  const days = options.days ?? 7;
  if (!Number.isInteger(days) || days < 1 || days > 7) {
    throw invalidInput("days must be an integer from 1 to 7. Use 3 for a short forecast.");
  }

  const { body, retrievedAt } = await requestJson(buildForecastUrl(location, { days }));

  return {
    location,
    days,
    forecast: forecastDays(body, days),
    units: FORECAST_UNITS,
    source: FORECAST_ENDPOINT,
    retrieved_at: retrievedAt,
  };
}

export async function getAirQuality(input: LocationInput): Promise<AirQualityResult> {
  const location = resolveLocation(input);
  const { body, retrievedAt } = await requestJson(buildAirQualityUrl(location));

  return {
    location,
    current: airQualityValues(body),
    units: AIR_QUALITY_UNITS,
    source: AIR_QUALITY_ENDPOINT,
    retrieved_at: retrievedAt,
  };
}
