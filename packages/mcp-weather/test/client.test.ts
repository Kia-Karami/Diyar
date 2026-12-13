import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { findCity, normalizeCityName, suggestCities } from "../src/cities.js";
import {
  AIR_QUALITY_ENDPOINT,
  CACHE_TTL_MS,
  FORECAST_ENDPOINT,
  WeatherError,
  clearCache,
  getAirQuality,
  getCurrentWeather,
  getForecast,
  resolveLocation,
} from "../src/client.js";
import { gregorianToJalali, isoDateToJalali, weekdayForIsoDate } from "../src/jalali.js";

function fixture<T>(name: string): T {
  const url = new URL(`./fixtures/${name}`, import.meta.url);
  return JSON.parse(readFileSync(url, "utf8")) as T;
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

const forecastFixture = fixture<unknown>("forecast.json");
const airQualityFixture = fixture<unknown>("air-quality.json");

let fetchMock: ReturnType<typeof vi.fn<typeof fetch>>;

beforeEach(() => {
  clearCache();
  fetchMock = vi.fn<typeof fetch>();
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function calledUrl(index: number): URL {
  return new URL(String(fetchMock.mock.calls[index]?.[0]));
}

async function captureError(action: () => Promise<unknown>): Promise<unknown> {
  try {
    await action();
  } catch (error) {
    return error;
  }
  throw new Error("Expected the action to reject");
}

describe("city resolution", () => {
  it("matches Persian and English names, ids, and aliases", () => {
    expect(findCity("تهران")?.name).toBe("Tehran");
    expect(findCity("TEHRAN")?.name).toBe("Tehran");
    expect(findCity("اصفهان")?.name).toBe("Isfahan");
    expect(findCity("Esfahan")?.name).toBe("Isfahan");
    expect(findCity("بندر انزلی")?.name).toBe("Bandar-e Anzali");
    expect(findCity("bandar-e anzali")?.name).toBe("Bandar-e Anzali");
    expect(findCity("kish")?.name).toBe("Kish");
  });

  it("normalizes ZWNJ, Arabic yeh, and Arabic kaf", () => {
    expect(normalizeCityName("خرم‌آباد")).toBe("خرم آباد");
    expect(findCity("خرم آباد")?.name).toBe("Khorramabad");
    expect(findCity("كرمانشاه")?.name).toBe("Kermanshah");
  });

  it("suggests close cities for a misspelling", () => {
    const suggestions = suggestCities("Tehram", 3).map((city) => city.name);
    expect(suggestions).toContain("Tehran");
  });

  it("resolves coordinates and validates them", () => {
    const location = resolveLocation({ latitude: 35.7, longitude: 51.4 });
    expect(location).toEqual({
      name: null,
      name_fa: null,
      latitude: 35.7,
      longitude: 51.4,
      timezone: "Asia/Tehran",
    });

    expect(() => resolveLocation({ latitude: 91, longitude: 51.4 })).toThrow(WeatherError);
    expect(() => resolveLocation({ latitude: 35.7, longitude: 181 })).toThrow(WeatherError);
    expect(() => resolveLocation({ latitude: 35.7 })).toThrow(/latitude and longitude/);
  });

  it("prefers an explicit city over coordinates", () => {
    const location = resolveLocation({ city: "شیراز", latitude: 1, longitude: 2 });
    expect(location.name).toBe("Shiraz");
    expect(location.latitude).toBe(29.5918);
  });
});

describe("jalali dates", () => {
  it("converts known Gregorian dates", () => {
    expect(gregorianToJalali(2026, 12, 13)).toEqual({ year: 1405, month: 9, day: 22 });
    expect(isoDateToJalali("2026-03-21")).toBe("1405-01-01");
    expect(isoDateToJalali("2026-12-13T18:15")).toBe("1405-09-22");
  });

  it("returns null for unusable dates and gives Persian weekdays", () => {
    expect(isoDateToJalali("not-a-date")).toBeNull();
    expect(isoDateToJalali("2026-13-99")).toBeNull();
    expect(weekdayForIsoDate("2026-12-13")).toEqual({ en: "Sunday", fa: "یکشنبه" });
  });
});

describe("weather_current", () => {
  it("maps current conditions and returns both calendars", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(forecastFixture));

    const result = await getCurrentWeather({ city: "تهران" });

    const called = calledUrl(0);
    expect(`${called.origin}${called.pathname}`).toBe(FORECAST_ENDPOINT);
    expect(called.searchParams.get("latitude")).toBe("35.6892");
    expect(called.searchParams.get("longitude")).toBe("51.389");
    expect(called.searchParams.get("timezone")).toBe("Asia/Tehran");
    expect(called.searchParams.get("temperature_unit")).toBe("celsius");
    expect(called.searchParams.get("wind_speed_unit")).toBe("kmh");
    expect(called.searchParams.get("precipitation_unit")).toBe("mm");
    expect(called.searchParams.get("current")).toContain("temperature_2m");
    expect(called.searchParams.get("daily")).toBeNull();

    expect(result.location.name).toBe("Tehran");
    expect(result.location.name_fa).toBe("تهران");
    expect(result.current.time).toBe("2026-12-13T18:15");
    expect(result.current.date).toBe("2026-12-13");
    expect(result.current.jalali_date).toBe("1405-09-22");
    expect(result.current.temperature_c).toBe(6.7);
    expect(result.current.apparent_temperature_c).toBe(3.6);
    expect(result.current.relative_humidity_percent).toBe(43);
    expect(result.current.precipitation_mm).toBe(0);
    expect(result.current.wind_speed_kmh).toBe(2.8);
    expect(result.current.wind_direction_deg).toBe(50);
    expect(result.current.is_day).toBe(false);
    expect(result.current.weather).toEqual({
      code: 2,
      description: "Partly cloudy",
      description_fa: "نیمه‌ابری",
    });
    expect(result.units.temperature_c).toBe("°C");
    expect(result.source).toBe(FORECAST_ENDPOINT);
    expect(Number.isNaN(Date.parse(result.retrieved_at))).toBe(false);
  });

  it("accepts latitude and longitude without a city", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(forecastFixture));

    const result = await getCurrentWeather({ latitude: 29.5918, longitude: 52.5837 });

    const called = calledUrl(0);
    expect(called.searchParams.get("latitude")).toBe("29.5918");
    expect(called.searchParams.get("longitude")).toBe("52.5837");
    expect(result.location.name).toBeNull();
    expect(result.current.temperature_c).toBe(6.7);
  });
});

describe("weather_forecast", () => {
  it("maps a 3-day forecast with Gregorian and Jalali dates", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(forecastFixture));

    const result = await getForecast({ city: "Shiraz", days: 3 });

    const called = calledUrl(0);
    expect(`${called.origin}${called.pathname}`).toBe(FORECAST_ENDPOINT);
    expect(called.searchParams.get("forecast_days")).toBe("3");
    expect(called.searchParams.get("daily")).toContain("temperature_2m_max");
    expect(called.searchParams.get("current")).toBeNull();

    expect(result.location.name).toBe("Shiraz");
    expect(result.days).toBe(3);
    expect(result.forecast).toHaveLength(3);

    const first = result.forecast[0];
    expect(first?.date).toBe("2026-12-13");
    expect(first?.jalali_date).toBe("1405-09-22");
    expect(first?.weekday).toBe("Sunday");
    expect(first?.weekday_fa).toBe("یکشنبه");
    expect(first?.weather).toEqual({
      code: 3,
      description: "Overcast",
      description_fa: "ابری",
    });
    expect(first?.temperature_max_c).toBe(9.6);
    expect(first?.temperature_min_c).toBe(0.6);
    expect(first?.precipitation_sum_mm).toBe(0);
    expect(first?.precipitation_probability_max_percent).toBe(3);
    expect(first?.wind_speed_max_kmh).toBe(6.4);
    expect(first?.wind_gusts_max_kmh).toBe(17.3);
    expect(first?.sunrise).toBe("2026-12-13T07:05");
    expect(first?.sunset).toBe("2026-12-13T16:51");
    expect(result.units.temperature_max_c).toBe("°C");
    expect(result.source).toBe(FORECAST_ENDPOINT);
  });

  it("defaults to seven days", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(forecastFixture));

    const result = await getForecast({ city: "Tehran" });

    expect(calledUrl(0).searchParams.get("forecast_days")).toBe("7");
    expect(result.days).toBe(7);
    expect(result.forecast).toHaveLength(7);
  });

  it("rejects an out-of-range day count without fetching", async () => {
    await expect(getForecast({ city: "Tehran", days: 0 })).rejects.toMatchObject({
      code: "invalid_input",
    });
    await expect(getForecast({ city: "Tehran", days: 8 })).rejects.toMatchObject({
      code: "invalid_input",
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("weather_air_quality", () => {
  it("maps pollutants and both AQI scales", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(airQualityFixture));

    const result = await getAirQuality({ city: "Mashhad" });

    const called = calledUrl(0);
    expect(`${called.origin}${called.pathname}`).toBe(AIR_QUALITY_ENDPOINT);
    expect(called.searchParams.get("latitude")).toBe("36.2605");
    expect(called.searchParams.get("longitude")).toBe("59.6168");
    expect(called.searchParams.get("timezone")).toBe("Asia/Tehran");
    expect(called.searchParams.get("current")).toContain("pm2_5");

    expect(result.location.name).toBe("Mashhad");
    expect(result.current.time).toBe("2026-12-13T17:30");
    expect(result.current.date).toBe("2026-12-13");
    expect(result.current.jalali_date).toBe("1405-09-22");
    expect(result.current.pm10_ug_m3).toBe(71.9);
    expect(result.current.pm2_5_ug_m3).toBe(71);
    expect(result.current.carbon_monoxide_ug_m3).toBe(2453);
    expect(result.current.nitrogen_dioxide_ug_m3).toBe(131.7);
    expect(result.current.sulphur_dioxide_ug_m3).toBe(142);
    expect(result.current.ozone_ug_m3).toBe(6);
    expect(result.current.us_aqi).toBe(150);
    expect(result.current.us_aqi_category).toBe("Unhealthy for sensitive groups");
    expect(result.current.us_aqi_category_fa).toBe("ناسالم برای گروه‌های حساس");
    expect(result.current.european_aqi).toBe(93);
    expect(result.current.european_aqi_category).toBe("Very poor");
    expect(result.current.european_aqi_category_fa).toBe("بسیار بد");
    expect(result.units.pm2_5_ug_m3).toBe("µg/m³");
    expect(result.source).toBe(AIR_QUALITY_ENDPOINT);
  });
});

describe("errors", () => {
  it("reports an unknown city with an actionable message and no fetch", async () => {
    const error = await captureError(() => getCurrentWeather({ city: "Atlantis" }));

    expect(error).toBeInstanceOf(WeatherError);
    expect(error).toMatchObject({ code: "unknown_city" });
    expect((error as Error).message).toContain("Atlantis");
    expect((error as Error).message).toMatch(/latitude and longitude/);
    expect((error as Error).message).toMatch(/Tehran/);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("reports missing coordinates as invalid input", async () => {
    await expect(getCurrentWeather({})).rejects.toMatchObject({ code: "invalid_input" });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("retries 429 twice with backoff, then succeeds", async () => {
    vi.useFakeTimers();
    fetchMock
      .mockResolvedValueOnce(new Response("", { status: 429 }))
      .mockResolvedValueOnce(new Response("", { status: 429 }))
      .mockResolvedValueOnce(jsonResponse(forecastFixture));

    const pending = getCurrentWeather({ city: "Tehran" });
    await vi.advanceTimersByTimeAsync(5_000);
    const result = await pending;

    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(result.current.temperature_c).toBe(6.7);
  });

  it("reports a rate-limit error after exhausting retries", async () => {
    vi.useFakeTimers();
    fetchMock.mockResolvedValue(new Response("", { status: 429 }));

    const assertion = expect(getCurrentWeather({ city: "Tehran" })).rejects.toMatchObject({
      code: "rate_limited",
      status: 429,
    });
    await vi.advanceTimersByTimeAsync(5_000);
    await assertion;
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it("reports a 5xx error after retries", async () => {
    vi.useFakeTimers();
    fetchMock.mockResolvedValue(new Response("upstream down", { status: 503 }));

    const assertion = expect(getForecast({ city: "Tehran" })).rejects.toMatchObject({
      code: "server_error",
      status: 503,
    });
    await vi.advanceTimersByTimeAsync(5_000);
    await assertion;
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it("reports malformed JSON as an invalid response", async () => {
    fetchMock.mockResolvedValueOnce(
      new Response("<html>not json</html>", {
        status: 200,
        headers: { "content-type": "text/html" },
      }),
    );

    const error = await captureError(() => getAirQuality({ city: "Tehran" }));

    expect(error).toMatchObject({ code: "invalid_response" });
    expect((error as Error).message).toMatch(/non-JSON response/);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("reports a missing current block as an invalid response", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse({ latitude: 35.7, longitude: 51.4 }));

    const error = await captureError(() => getCurrentWeather({ city: "Tehran" }));

    expect(error).toMatchObject({ code: "invalid_response" });
    expect((error as Error).message).toMatch(/missing current/);
  });
});

describe("caching", () => {
  it("caches a GET for ten minutes", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-13T00:00:00.000Z"));
    fetchMock.mockImplementation(() => Promise.resolve(jsonResponse(forecastFixture)));

    const first = await getCurrentWeather({ city: "Tehran" });
    const second = await getCurrentWeather({ city: "Tehran" });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(second.retrieved_at).toBe(first.retrieved_at);

    vi.advanceTimersByTime(CACHE_TTL_MS + 1);
    await getCurrentWeather({ city: "Tehran" });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});
