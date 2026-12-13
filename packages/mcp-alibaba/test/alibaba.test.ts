import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  AlibabaError,
  clearCache,
  searchBuses,
  searchFlights,
  searchHotels,
  searchTrains,
} from "../src/client.js";
import { parseTravelDate } from "../src/dates.js";
import {
  handleSearchBuses,
  handleSearchFlights,
  handleSearchHotels,
  handleSearchTrains,
} from "../src/tools.js";

function fixture(name: string): unknown {
  return JSON.parse(
    readFileSync(fileURLToPath(new URL(`./fixtures/${name}`, import.meta.url)), "utf8"),
  ) as unknown;
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function textResponse(body: string, status = 200): Response {
  return new Response(body, { status, headers: { "content-type": "text/plain" } });
}

const fetchMock = vi.fn();

beforeEach(() => {
  clearCache();
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

function callUrl(index: number): string {
  const call = fetchMock.mock.calls[index] as [string, RequestInit] | undefined;
  return call?.[0] ?? "";
}

function callInit(index: number): RequestInit {
  const call = fetchMock.mock.calls[index] as [string, RequestInit] | undefined;
  return call?.[1] ?? {};
}

function requestBody(index: number): Record<string, unknown> {
  const body = callInit(index).body;
  if (typeof body !== "string") {
    throw new Error("Request body was not a string");
  }
  return JSON.parse(body) as Record<string, unknown>;
}

function flightSearch(overrides: Partial<Parameters<typeof searchFlights>[0]> = {}) {
  return searchFlights({
    origin: "THR",
    destination: "MHD",
    date: "2026-12-20",
    adults: 1,
    children: 0,
    infants: 0,
    ...overrides,
  });
}

function trainSearch(overrides: Partial<Parameters<typeof searchTrains>[0]> = {}) {
  return searchTrains({
    origin: "THR",
    destination: "MHD",
    date: "2026-12-20",
    passengers: 1,
    ...overrides,
  });
}

function busSearch(overrides: Partial<Parameters<typeof searchBuses>[0]> = {}) {
  return searchBuses({
    origin: "THR",
    destination: "MHD",
    date: "2026-12-20",
    passengers: 1,
    ...overrides,
  });
}

function hotelSearch(overrides: Partial<Parameters<typeof searchHotels>[0]> = {}) {
  return searchHotels({
    city: "تهران",
    check_in: "1405-09-29",
    check_out: "1405-09-30",
    guests: 1,
    ...overrides,
  });
}

describe("Jalali/Gregorian dates", () => {
  it("accepts a Gregorian date and returns both calendars", () => {
    const date = parseTravelDate("2026-12-20");
    expect(date.gregorian).toBe("2026-12-20");
    expect(date.jalali).toBe("1405-09-29");
    expect(date.jdn).toBeGreaterThan(0);
  });

  it("accepts a Jalali date and returns both calendars", () => {
    const date = parseTravelDate("1405-09-29");
    expect(date.gregorian).toBe("2026-12-20");
    expect(date.jalali).toBe("1405-09-29");
  });

  it("accepts slashes and Persian digits", () => {
    expect(parseTravelDate("۱۴۰۵/۰۹/۲۹").gregorian).toBe("2026-12-20");
  });

  it("rejects an impossible Gregorian date", () => {
    expect(() => parseTravelDate("2026-02-30")).toThrow(/invalid gregorian date/i);
  });

  it("rejects an impossible Jalali date", () => {
    expect(() => parseTravelDate("1405-12-30")).toThrow(/invalid jalali date/i);
  });

  it("rejects an ambiguous year", () => {
    expect(() => parseTravelDate("1650-01-01")).toThrow(/ambiguous/i);
  });
});

describe("searchFlights", () => {
  it("posts the normalized query, polls the result and maps flights to Toman", async () => {
    fetchMock
      .mockResolvedValueOnce(jsonResponse(fixture("flight-post.json")))
      .mockResolvedValueOnce(jsonResponse(fixture("flight-get.json")));

    const result = await flightSearch({ adults: 2, children: 1, infants: 1 });

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(callUrl(0)).toBe("https://ws.alibaba.ir/api/v1/flights/domestic/available");
    expect(callInit(0).method).toBe("POST");
    const body = requestBody(0);
    expect(body).toMatchObject({
      origin: "THR",
      destination: "MHD",
      departureDate: "2026-12-20",
      adult: 2,
      child: 1,
      infant: 1,
    });
    expect(callUrl(1)).toBe(
      "https://ws.alibaba.ir/api/v1/flights/domestic/available/TEST_FLIGHT_REQUEST",
    );

    expect(result.source).toContain("ws.alibaba.ir");
    expect(Number.isNaN(Date.parse(result.retrieved_at))).toBe(false);
    expect(result.count).toBe(2);
    expect(result.total_count).toBe(2);
    expect(result.truncated).toBe(false);
    expect(result.query.date).toEqual({ gregorian: "2026-12-20", jalali: "1405-09-29" });

    const first = result.flights[0];
    expect(first?.airline).toBe("هواپیمایی مهر");
    expect(first?.airline_code).toBe("MH");
    expect(first?.flight_number).toBe("4200");
    expect(first?.departure).toEqual({
      gregorian: "2026-12-20",
      jalali: "1405-09-29",
      time: "06:50",
    });
    // The API returns Rial; 80,000,000 Rial is 8,000,000 Toman per adult.
    expect(first?.price_toman).toBe(8_000_000);
    // 2 adults + 1 child at 80,000,000 Rial, 1 infant at 8,000,000 Rial.
    expect(first?.total_price_toman).toBe(24_800_000);
    expect(first?.charter).toBe(true);
    expect(first?.url).toContain("https://www.alibaba.ir/flights/THR-MHD");
    expect(first?.url).toContain("departing=1405-09-29");
  });

  it("returns an empty list with a message when there are no flights", async () => {
    fetchMock
      .mockResolvedValueOnce(jsonResponse(fixture("flight-post.json")))
      .mockResolvedValueOnce(jsonResponse({ result: { isCompleted: true, departing: [] } }));

    const result = await flightSearch();
    expect(result.count).toBe(0);
    expect(result.flights).toEqual([]);
    expect(result.message).toMatch(/no flights/i);
  });

  it("rejects an invalid date before any network call", async () => {
    await expect(flightSearch({ date: "2026-02-30" })).rejects.toThrow(/invalid gregorian date/i);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("rejects the same origin and destination", async () => {
    await expect(flightSearch({ destination: "THR" })).rejects.toThrow(/must be different/i);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("surfaces validation errors from the API", async () => {
    fetchMock.mockResolvedValueOnce(
      jsonResponse(
        {
          result: { errors: { Origin: ["The Origin field is required."] }, status: 400 },
          success: true,
        },
        400,
      ),
    );

    await expect(flightSearch()).rejects.toThrow(/Origin: The Origin field is required/i);
  });

  it("retries a 429 once and then succeeds", async () => {
    vi.useFakeTimers();
    fetchMock
      .mockResolvedValueOnce(new Response(null, { status: 429 }))
      .mockResolvedValueOnce(jsonResponse(fixture("flight-post.json")))
      .mockResolvedValueOnce(jsonResponse(fixture("flight-get.json")));

    const promise = flightSearch();
    await vi.runAllTimersAsync();
    const result = await promise;

    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(result.count).toBe(2);
  });

  it("gives up after two retries of a 429", async () => {
    vi.useFakeTimers();
    fetchMock
      .mockResolvedValueOnce(new Response(null, { status: 429 }))
      .mockResolvedValueOnce(new Response(null, { status: 429 }))
      .mockResolvedValueOnce(new Response(null, { status: 429 }));

    const promise = flightSearch().catch((error: unknown) => error);
    await vi.runAllTimersAsync();
    const error = await promise;

    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(error).toBeInstanceOf(AlibabaError);
    expect((error as Error).message).toMatch(/rate-limiting/i);
  });

  it("gives up after retrying a 5xx", async () => {
    vi.useFakeTimers();
    fetchMock
      .mockResolvedValueOnce(new Response(null, { status: 502 }))
      .mockResolvedValueOnce(new Response(null, { status: 503 }))
      .mockResolvedValueOnce(new Response(null, { status: 500 }));

    const promise = flightSearch().catch((error: unknown) => error);
    await vi.runAllTimersAsync();
    const error = await promise;

    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect((error as Error).message).toMatch(/server error/i);
  });

  it("rejects malformed JSON with a clear message", async () => {
    fetchMock.mockResolvedValueOnce(textResponse("{not json"));
    await expect(flightSearch()).rejects.toThrow(/malformed response/i);
  });

  it("caches an identical search for 60 seconds", async () => {
    fetchMock
      .mockResolvedValueOnce(jsonResponse(fixture("flight-post.json")))
      .mockResolvedValueOnce(jsonResponse(fixture("flight-get.json")))
      .mockResolvedValueOnce(jsonResponse(fixture("flight-post.json")))
      .mockResolvedValueOnce(jsonResponse(fixture("flight-get.json")));

    await flightSearch();
    await flightSearch();
    expect(fetchMock).toHaveBeenCalledTimes(2);

    vi.useFakeTimers();
    vi.advanceTimersByTime(60_001);
    await flightSearch();
    expect(fetchMock).toHaveBeenCalledTimes(4);
  });
});

describe("searchTrains", () => {
  it("posts the query, fetches results and maps operator, price and availability", async () => {
    fetchMock
      .mockResolvedValueOnce(jsonResponse(fixture("train-post.json")))
      .mockResolvedValueOnce(jsonResponse(fixture("train-get.json")));

    const result = await trainSearch({ passengers: 2 });

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(callUrl(0)).toBe("https://ws.alibaba.ir/api/v2/train/available");
    expect(callInit(0).method).toBe("POST");
    expect(requestBody(0)).toMatchObject({
      origin: "THR",
      destination: "MHD",
      departureDate: "2026-12-20",
      passengerCount: 2,
      ticketType: "Family",
    });
    expect(callUrl(1)).toBe("https://ws.alibaba.ir/api/v2/train/available/TEST_TRAIN_REQUEST");

    expect(result.count).toBe(2);
    expect(result.query.date).toEqual({ gregorian: "2026-12-20", jalali: "1405-09-29" });
    const first = result.trains[0];
    expect(first?.operator).toBe("نورالرضا");
    expect(first?.train_number).toBe(584);
    expect(first?.departure?.jalali).toBe("1405-09-29");
    expect(first?.price_toman).toBe(3_714_050);
    expect(first?.full_price_toman).toBe(4_160_000);
    expect(first?.seats_available).toBe(0);
    expect(first?.compartment).toBe(true);
    expect(first?.available).toBe(true);
    expect(first?.url).toContain("https://www.alibaba.ir/train/THR-MHD");
  });

  it("returns an empty list when there are no trains", async () => {
    fetchMock
      .mockResolvedValueOnce(jsonResponse(fixture("train-post.json")))
      .mockResolvedValueOnce(jsonResponse({ result: { departing: [], isCompleted: true } }));

    const result = await trainSearch();
    expect(result.count).toBe(0);
    expect(result.message).toMatch(/no trains/i);
  });
});

describe("searchBuses", () => {
  it("resolves numeric city codes, searches and maps buses", async () => {
    fetchMock
      .mockResolvedValueOnce(jsonResponse(fixture("bus-stations-thr.json")))
      .mockResolvedValueOnce(jsonResponse(fixture("bus-stations-mhd.json")))
      .mockResolvedValueOnce(jsonResponse(fixture("bus-get.json")));

    const result = await busSearch({ passengers: 2 });

    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(decodeURIComponent(callUrl(0))).toContain("q={ct:'THR'}");
    expect(decodeURIComponent(callUrl(1))).toContain("q={ct:'MHD'}");
    const searchUrl = callUrl(2);
    expect(searchUrl).toContain("https://ws.alibaba.ir/api/v2/bus/available?");
    expect(searchUrl).toContain("orginCityCode=11320000");
    expect(searchUrl).toContain("destinationCityCode=31310000");
    expect(searchUrl).toContain("requestDate=2026-12-20");
    expect(searchUrl).toContain("passengerCount=2");
    expect(searchUrl).toContain("serviceType=Bus");

    expect(result.availability).toBe("Available");
    expect(result.count).toBe(2);
    expect(result.buses[0]?.company).toBe("آرو (پایانه جنوب)");
    expect(result.buses[0]?.price_toman).toBe(1_610_000);
    expect(result.buses[0]?.seats_available).toBe(15);
    expect(result.buses[0]?.departure?.jalali).toBe("1405-09-29");
    expect(result.buses[0]?.url).toBe("https://www.alibaba.ir/bus/THR-MHD?departing=1405-09-29");
  });

  it("reports a route that Alibaba marks unavailable", async () => {
    fetchMock
      .mockResolvedValueOnce(jsonResponse(fixture("bus-stations-thr.json")))
      .mockResolvedValueOnce(jsonResponse(fixture("bus-stations-mhd.json")))
      .mockResolvedValueOnce(
        jsonResponse({
          result: {
            routeAvailability: "PermanentlyUnavailable",
            availableList: [],
          },
        }),
      );

    const result = await busSearch();
    expect(result.availability).toBe("PermanentlyUnavailable");
    expect(result.count).toBe(0);
    expect(result.message).toContain("PermanentlyUnavailable");
  });
});

describe("searchHotels", () => {
  it("resolves the destination, posts the date range and maps stays", async () => {
    fetchMock
      .mockResolvedValueOnce(jsonResponse(fixture("hotel-suggest.json")))
      .mockResolvedValueOnce(jsonResponse(fixture("hotel-get.json")));

    const result = await hotelSearch({ guests: 2 });

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(decodeURIComponent(callUrl(0))).toContain("Keyword=تهران");
    expect(callUrl(1)).toBe("https://ws.alibaba.ir/api/v2/accommodation/Available/Search");
    expect(callInit(1).method).toBe("POST");
    const body = requestBody(1) as {
      destination: string;
      location: string;
      pageSize: number;
      date: { startTime: { seconds: number }; endTime: { seconds: number } };
    };
    expect(body.destination).toBe("city-tehran");
    expect(body.location).toBe("city-tehran");
    expect(body.pageSize).toBe(30);
    expect(body.date.startTime.seconds).toBe(1_797_724_800);
    expect(body.date.endTime.seconds).toBe(1_797_811_200);

    expect(result.count).toBe(2);
    expect(result.total_count).toBe(1314);
    expect(result.query.destination).toBe("city-tehran");
    expect(result.query.check_in).toEqual({ gregorian: "2026-12-20", jalali: "1405-09-29" });
    expect(result.query.check_out).toEqual({ gregorian: "2026-12-21", jalali: "1405-09-30" });

    const first = result.hotels[0];
    expect(first?.name).toContain("آپارتمان");
    expect(first?.name_en).toBeNull();
    expect(first?.type).toBe("apartment");
    expect(first?.price_toman).toBe(4_500_000);
    expect(first?.total_price_toman).toBe(4_730_000);
    expect(first?.location.city).toBe("تهران");
    expect(first?.rating).toEqual({ score: 4.3, count: 70 });
    expect(first?.url).toBe(
      "https://www.alibaba.ir/accommodation/apartment-500609?checkin=1405-09-29&checkout=1405-09-30&count=2&city=city-tehran",
    );
  });

  it("rejects a check-out that is not after check-in", async () => {
    await expect(hotelSearch({ check_out: "1405-09-29" })).rejects.toThrow(
      /check-out must be after check-in/i,
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("returns an empty list when there are no stays", async () => {
    fetchMock
      .mockResolvedValueOnce(jsonResponse(fixture("hotel-suggest.json")))
      .mockResolvedValueOnce(jsonResponse({ result: { items: [], total: 0 } }));

    const result = await hotelSearch();
    expect(result.count).toBe(0);
    expect(result.message).toMatch(/no hotels/i);
  });
});

describe("tool handlers", () => {
  it("wraps a successful search as pretty JSON", async () => {
    fetchMock
      .mockResolvedValueOnce(jsonResponse(fixture("flight-post.json")))
      .mockResolvedValueOnce(jsonResponse(fixture("flight-get.json")));

    const result = await handleSearchFlights({
      origin: "THR",
      destination: "MHD",
      date: "2026-12-20",
      adults: 1,
      children: 0,
      infants: 0,
    });
    expect(result.isError).toBeUndefined();
    const parsed = JSON.parse(result.content[0]?.text ?? "{}") as {
      source?: string;
      count?: number;
    };
    expect(parsed.source).toContain("ws.alibaba.ir");
    expect(parsed.count).toBe(2);
  });

  it("returns an actionable error message", async () => {
    const result = await handleSearchHotels({
      city: "تهران",
      check_in: "2026-02-30",
      check_out: "2026-03-02",
      guests: 1,
    });
    expect(result.isError).toBe(true);
    expect(result.content[0]?.text).toMatch(/^Error: /);
    expect(result.content[0]?.text).toMatch(/invalid gregorian date/i);
  });

  it("exposes handlers for trains and buses", async () => {
    fetchMock
      .mockResolvedValueOnce(jsonResponse(fixture("train-post.json")))
      .mockResolvedValueOnce(jsonResponse(fixture("train-get.json")));
    const trains = await handleSearchTrains({
      origin: "THR",
      destination: "MHD",
      date: "2026-12-20",
      passengers: 1,
    });
    expect(JSON.parse(trains.content[0]?.text ?? "{}")).toHaveProperty("trains");

    fetchMock
      .mockResolvedValueOnce(jsonResponse(fixture("bus-stations-thr.json")))
      .mockResolvedValueOnce(jsonResponse(fixture("bus-stations-mhd.json")))
      .mockResolvedValueOnce(jsonResponse(fixture("bus-get.json")));
    const buses = await handleSearchBuses({
      origin: "THR",
      destination: "MHD",
      date: "2026-12-20",
      passengers: 1,
    });
    expect(JSON.parse(buses.content[0]?.text ?? "{}")).toHaveProperty("buses");
  });
});
