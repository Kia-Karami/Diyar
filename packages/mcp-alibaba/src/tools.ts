import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import {
  AlibabaError,
  searchBuses,
  searchFlights,
  searchHotels,
  searchTrains,
  type BusSearchInput,
  type FlightSearchInput,
  type HotelSearchInput,
  type TrainSearchInput,
} from "./client.js";

interface ToolResult {
  [key: string]: unknown;
  content: Array<{ type: "text"; text: string }>;
  isError?: boolean;
}

function ok(data: unknown): ToolResult {
  return {
    content: [{ type: "text", text: JSON.stringify(data, null, 2) }],
  };
}

function fail(error: unknown): ToolResult {
  const message =
    error instanceof AlibabaError
      ? error.message
      : error instanceof Error
        ? error.message
        : "Unknown error.";
  return {
    content: [{ type: "text", text: `Error: ${message}` }],
    isError: true,
  };
}

const DATE_DESCRIPTION =
  "Travel date as YYYY-MM-DD. Gregorian (e.g. 2026-12-20) and Jalali (e.g. 1405-09-29) are both accepted; years 1200-1599 are read as Jalali, years 1700+ as Gregorian. Persian digits are fine.";

const CITY_DESCRIPTION =
  "City: a three-letter city code (THR, MHD, IFN, SYZ, TBZ, ...) or a supported Persian/English city name (تهران, Tehran).";

export async function handleSearchFlights(input: FlightSearchInput): Promise<ToolResult> {
  try {
    return ok(await searchFlights(input));
  } catch (error: unknown) {
    return fail(error);
  }
}

export async function handleSearchTrains(input: TrainSearchInput): Promise<ToolResult> {
  try {
    return ok(await searchTrains(input));
  } catch (error: unknown) {
    return fail(error);
  }
}

export async function handleSearchBuses(input: BusSearchInput): Promise<ToolResult> {
  try {
    return ok(await searchBuses(input));
  } catch (error: unknown) {
    return fail(error);
  }
}

export async function handleSearchHotels(input: HotelSearchInput): Promise<ToolResult> {
  try {
    return ok(await searchHotels(input));
  } catch (error: unknown) {
    return fail(error);
  }
}

export function registerTools(server: McpServer): void {
  server.registerTool(
    "alibaba_search_flights",
    {
      title: "Search Alibaba.ir domestic flights",
      description:
        "Search public domestic flight availability on Alibaba.ir. Returns airline, flight number, departure/arrival in Jalali and Gregorian, price per adult and total in Toman, cabin, aircraft, seats left and the public Alibaba.ir URL. Read-only: this tool never books, logs in or changes anything. Prices come from the API in Rial and are converted to Toman (divided by 10); confirm on the site before buying. Persian example: «پرواز تهران به مشهد برای ۲۹ آذر».",
      inputSchema: {
        origin: z.string().min(1).describe(CITY_DESCRIPTION),
        destination: z.string().min(1).describe(CITY_DESCRIPTION),
        date: z.string().min(1).describe(DATE_DESCRIPTION),
        passengers: z
          .number()
          .int()
          .min(1)
          .max(9)
          .default(1)
          .describe("Number of adult passengers, at least 1. Children and infants are separate."),
        children: z.number().int().min(0).max(9).default(0).describe("Number of children."),
        infants: z.number().int().min(0).max(9).default(0).describe("Number of infants."),
      },
    },
    async (input) =>
      handleSearchFlights({
        origin: input.origin,
        destination: input.destination,
        date: input.date,
        adults: input.passengers ?? 1,
        children: input.children ?? 0,
        infants: input.infants ?? 0,
      }),
  );

  server.registerTool(
    "alibaba_search_trains",
    {
      title: "Search Alibaba.ir trains",
      description:
        "Search public train availability on Alibaba.ir. Returns operator, train and wagon, departure/arrival in Jalali and Gregorian, price in Toman, seat availability, compartment details, refundability and the public Alibaba.ir URL. Read-only: this tool never books, logs in or changes anything. Persian example: «قطار تهران به مشهد برای ۲۹ آذر برای یک نفر».",
      inputSchema: {
        origin: z.string().min(1).describe(CITY_DESCRIPTION),
        destination: z.string().min(1).describe(CITY_DESCRIPTION),
        date: z.string().min(1).describe(DATE_DESCRIPTION),
        passengers: z
          .number()
          .int()
          .min(1)
          .max(10)
          .default(1)
          .describe("Number of passengers, at least 1."),
      },
    },
    async (input) =>
      handleSearchTrains({
        origin: input.origin,
        destination: input.destination,
        date: input.date,
        passengers: input.passengers ?? 1,
      }),
  );

  server.registerTool(
    "alibaba_search_buses",
    {
      title: "Search Alibaba.ir buses",
      description:
        "Search public intercity bus availability on Alibaba.ir. Returns company, bus type, departure in Jalali and Gregorian, terminals, price in Toman, seats left, refundability and the public Alibaba.ir URL. Read-only: this tool never books, logs in or changes anything. Persian example: «اتوبوس تهران به مشهد برای ۲۹ آذر».",
      inputSchema: {
        origin: z.string().min(1).describe(CITY_DESCRIPTION),
        destination: z.string().min(1).describe(CITY_DESCRIPTION),
        date: z.string().min(1).describe(DATE_DESCRIPTION),
        passengers: z
          .number()
          .int()
          .min(1)
          .max(10)
          .default(1)
          .describe("Number of passengers, at least 1."),
      },
    },
    async (input) =>
      handleSearchBuses({
        origin: input.origin,
        destination: input.destination,
        date: input.date,
        passengers: input.passengers ?? 1,
      }),
  );

  server.registerTool(
    "alibaba_search_hotels",
    {
      title: "Search Alibaba.ir hotels and stays",
      description:
        "Search public hotel, apartment and stay availability on Alibaba.ir (Jabama inventory). Returns name, type, stars, nightly price in Toman, location, rating, instant-booking flag and the public Alibaba.ir URL. Read-only: this tool never books, logs in or changes anything. Persian example: «هتل در تهران از ۲۹ آذر تا ۳۰ آذر برای ۲ نفر».",
      inputSchema: {
        city: z
          .string()
          .min(1)
          .describe(
            "City name in Persian or English, or a hotel destination slug such as city-tehran.",
          ),
        check_in: z.string().min(1).describe(`Check-in date. ${DATE_DESCRIPTION}`),
        check_out: z
          .string()
          .min(1)
          .describe(`Check-out date. ${DATE_DESCRIPTION} It must be after check-in.`),
        guests: z
          .number()
          .int()
          .min(1)
          .max(16)
          .default(1)
          .describe("Number of guests, at least 1."),
      },
    },
    async (input) =>
      handleSearchHotels({
        city: input.city,
        check_in: input.check_in,
        check_out: input.check_out,
        guests: input.guests ?? 1,
      }),
  );
}
