import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { fetchJson, NeshanError, requireApiKey, type ApiResponse } from "./client.js";
import {
  formatLatLng,
  haversineMeters,
  parseLatLng,
  resolveLocation,
  type LatLng,
} from "./validation.js";

const GEOCODE_ENDPOINT = "https://api.neshan.org/geocoding/v1";
const REVERSE_ENDPOINT = "https://api.neshan.org/v5/reverse";
const DIRECTION_ENDPOINT = "https://api.neshan.org/v4/direction";
const MATRIX_ENDPOINT = "https://api.neshan.org/v1/distance-matrix";
const SEARCH_ENDPOINT = "https://api.neshan.org/v3/search";

/** Neshan search requires a reference point. Fall back to central Tehran. */
const DEFAULT_CENTER: LatLng = { lat: 35.6892, lng: 51.389 };

const locationSchema = z
  .union([
    z.string().describe('Coordinates as a "lat,lng" string, e.g. "35.7000,51.4000".'),
    z.object({
      lat: z.number().describe("Latitude in decimal degrees (-90 to 90)."),
      lng: z.number().describe("Longitude in decimal degrees (-180 to 180)."),
    }),
  ])
  .describe('A point as "lat,lng" or as an object with separate lat and lng numbers.');

interface GeocodeItem {
  location?: { latitude?: number; longitude?: number };
  province?: string;
  city?: string;
  neighbourhood?: string;
  unMatchedTerm?: string;
}

interface GeocodeResponse {
  items?: GeocodeItem[];
}

interface GeocodeResult {
  location: { latitude: number; longitude: number };
  province: string | null;
  city: string | null;
  neighbourhood: string | null;
  unMatchedTerm: string | null;
}

interface ReverseResponse {
  status?: string;
  formatted_address?: string;
  route_name?: string;
  route_type?: string;
  neighbourhood?: string;
  city?: string;
  state?: string;
  place?: string | null;
  municipality_zone?: string;
  in_traffic_zone?: boolean;
  in_odd_even_zone?: boolean;
  addresses?: unknown[];
}

interface TextValue {
  value?: number;
  text?: string;
}

interface DirectionStep {
  name?: string;
  instruction?: string;
  type?: string;
  modifier?: string;
  bearing_after?: number;
  exit?: number;
  distance?: TextValue;
  duration?: TextValue;
  start_location?: number[];
  startLocation?: number[];
}

interface DirectionLeg {
  summary?: string;
  distance?: TextValue;
  duration?: TextValue;
  steps?: DirectionStep[];
}

interface DirectionRoute {
  overview_polyline?: { points?: string };
  legs?: DirectionLeg[];
}

interface DirectionResponse {
  routes?: DirectionRoute[];
}

interface MatrixElement {
  status?: string;
  distance?: TextValue;
  duration?: TextValue;
}

interface MatrixRow {
  elements?: MatrixElement[];
}

interface MatrixResponse {
  status?: string;
  rows?: MatrixRow[];
  origin_addresses?: string[];
  destination_addresses?: string[];
}

interface SearchItem {
  title?: string;
  address?: string;
  category?: string;
  type?: string;
  region?: string;
  neighbourhood?: string;
  location?: { x?: number; y?: number };
  poiHash?: string;
}

interface SearchResponse {
  count?: number;
  items?: SearchItem[];
}

function ok(data: unknown): {
  content: Array<{ type: "text"; text: string }>;
} {
  return {
    content: [{ type: "text", text: JSON.stringify(data, null, 2) }],
  };
}

function fail(error: unknown): {
  content: Array<{ type: "text"; text: string }>;
  isError: true;
} {
  const message = error instanceof Error ? error.message : String(error);
  return {
    content: [{ type: "text", text: `Error: ${message}` }],
    isError: true,
  };
}

function sourceLabel(label: string, endpoint: string): string {
  return `${label} (${endpoint})`;
}

function sumValues(values: Array<number | undefined>): number | null {
  const numbers = values.filter(
    (value): value is number => typeof value === "number" && Number.isFinite(value),
  );
  if (numbers.length === 0) {
    return null;
  }
  return numbers.reduce((total, value) => total + value, 0);
}

function normalizeStep(step: DirectionStep, legIndex: number): Record<string, unknown> {
  const start = step.start_location ?? step.startLocation;
  const startLocation =
    Array.isArray(start) && start.length >= 2 ? { longitude: start[0], latitude: start[1] } : null;

  return {
    leg_index: legIndex,
    name: step.name ?? null,
    instruction: step.instruction ?? null,
    maneuver: step.type ?? null,
    modifier: step.modifier ?? null,
    bearing_after: step.bearing_after ?? null,
    exit: step.exit ?? null,
    distance_meters: step.distance?.value ?? null,
    distance_text: step.distance?.text ?? null,
    duration_seconds: step.duration?.value ?? null,
    duration_text: step.duration?.text ?? null,
    start_location: startLocation,
  };
}

export function registerTools(server: McpServer): void {
  server.registerTool(
    "neshan_geocode",
    {
      title: "Geocode an address (Neshan)",
      description:
        "Convert a written Iranian address to coordinates, structured place components, and a formatted address. Returns up to the matches Neshan provides, best first. Read-only, no side effects. Persian example: نشانی «تهران، میدان آزادی» را به مختصات تبدیل می‌کند.",
      inputSchema: {
        address: z
          .string()
          .trim()
          .min(1, "address must not be empty")
          .describe(
            "Address text, best ordered province, city, square, street, alley. Persian or English.",
          ),
      },
    },
    async ({ address }) => {
      try {
        const apiKey = requireApiKey();
        const geo = await fetchJson<GeocodeResponse>(
          "/geocoding/v1",
          { json: JSON.stringify({ address }) },
          apiKey,
        );

        const items = Array.isArray(geo.data.items) ? geo.data.items : [];
        const results: GeocodeResult[] = items.flatMap((item) => {
          const latitude = item.location?.latitude;
          const longitude = item.location?.longitude;
          if (
            typeof latitude !== "number" ||
            !Number.isFinite(latitude) ||
            typeof longitude !== "number" ||
            !Number.isFinite(longitude)
          ) {
            return [];
          }
          return [
            {
              location: { latitude, longitude },
              province: item.province ?? null,
              city: item.city ?? null,
              neighbourhood: item.neighbourhood ?? null,
              unMatchedTerm: item.unMatchedTerm ?? null,
            },
          ];
        });

        const top = results[0];
        if (top === undefined) {
          throw new NeshanError(
            `Neshan found no usable match for "${address}". Add the province, city, or a nearby landmark and try again.`,
          );
        }

        let reverse: ApiResponse<ReverseResponse> | null = null;
        let reverseNote: string | null = null;
        try {
          reverse = await fetchJson<ReverseResponse>(
            "/v5/reverse",
            { lat: top.location.latitude, lng: top.location.longitude },
            apiKey,
          );
        } catch (error) {
          reverseNote = `formatted_address could not be retrieved: ${
            error instanceof Error ? error.message : String(error)
          }`;
        }

        const formattedAddress =
          typeof reverse?.data.formatted_address === "string"
            ? reverse.data.formatted_address
            : null;

        return ok({
          source: sourceLabel(
            "Neshan Geocoding API v1 + Reverse Geocoding API v5",
            `${GEOCODE_ENDPOINT} ; ${REVERSE_ENDPOINT}`,
          ),
          retrieved_at: reverse?.retrieved_at ?? geo.retrieved_at,
          cached: geo.cached && (reverse?.cached ?? true),
          query: { address },
          formatted_address: formattedAddress,
          location: top.location,
          components: {
            province: top.province,
            city: top.city,
            neighbourhood: top.neighbourhood,
            unMatchedTerm: top.unMatchedTerm,
          },
          results,
          ...(reverseNote === null ? {} : { formatted_address_note: reverseNote }),
        });
      } catch (error) {
        return fail(error);
      }
    },
  );

  server.registerTool(
    "neshan_reverse_geocode",
    {
      title: "Reverse geocode coordinates (Neshan)",
      description:
        "Convert coordinates to a formatted Persian address and address components (province, city, neighbourhood, route, traffic zones). Read-only, no side effects. Persian example: مختصات «35.7000,51.4000» را به آدرس تبدیل می‌کند.",
      inputSchema: {
        location: z
          .string()
          .optional()
          .describe('Optional coordinates as "lat,lng", e.g. "35.7000,51.4000".'),
        lat: z.number().optional().describe("Latitude (-90 to 90). Use with lng."),
        lng: z.number().optional().describe("Longitude (-180 to 180). Use with lat."),
      },
    },
    async ({ location, lat, lng }) => {
      try {
        const apiKey = requireApiKey();
        const point = resolveLocation(location, lat, lng, "location");
        const response = await fetchJson<ReverseResponse>(
          "/v5/reverse",
          { lat: point.lat, lng: point.lng },
          apiKey,
        );

        if (
          response.data === null ||
          typeof response.data !== "object" ||
          Array.isArray(response.data)
        ) {
          throw new NeshanError(
            "Neshan returned an unexpected reverse-geocoding response. Retry, and if it persists the service is unhealthy.",
          );
        }

        return ok({
          ...response.data,
          source: sourceLabel("Neshan Reverse Geocoding API v5", REVERSE_ENDPOINT),
          retrieved_at: response.retrieved_at,
          cached: response.cached,
          query: point,
        });
      } catch (error) {
        return fail(error);
      }
    },
  );

  server.registerTool(
    "neshan_route",
    {
      title: "Route between two points (Neshan)",
      description:
        "Calculate a car or motorcycle route with live traffic, returning distance, duration, and turn-by-turn steps. Set alternatives to request alternate routes. Read-only, no side effects. Persian example: مسیر خودرویی از «35.7000,51.4000» تا «35.7448,51.3753» را حساب می‌کند.",
      inputSchema: {
        origin: locationSchema.describe("Start point."),
        destination: locationSchema.describe("End point."),
        vehicle: z
          .enum(["car", "motorcycle"])
          .default("car")
          .describe("Vehicle type. Neshan supports car and motorcycle for this service."),
        alternatives: z
          .boolean()
          .default(false)
          .describe("Ask Neshan for alternate routes when available."),
      },
    },
    async ({ origin, destination, vehicle, alternatives }) => {
      try {
        const apiKey = requireApiKey();
        const originPoint = parseLatLng(origin, "origin");
        const destinationPoint = parseLatLng(destination, "destination");

        const response = await fetchJson<DirectionResponse>(
          "/v4/direction",
          {
            type: vehicle,
            origin: formatLatLng(originPoint),
            destination: formatLatLng(destinationPoint),
            alternative: alternatives ? "true" : "false",
          },
          apiKey,
        );

        const rawRoutes = Array.isArray(response.data.routes) ? response.data.routes : [];

        const routes = rawRoutes.flatMap((route, index) => {
          const legs = Array.isArray(route.legs) ? route.legs : [];
          if (legs.length === 0) {
            return [];
          }

          const steps = legs.flatMap((leg, legIndex) =>
            (leg.steps ?? []).map((step) => normalizeStep(step, legIndex)),
          );
          const soleLeg = legs.length === 1 ? legs[0] : undefined;

          return [
            {
              index,
              summary: legs[0]?.summary ?? null,
              distance_meters: sumValues(legs.map((leg) => leg.distance?.value)),
              distance_text: soleLeg?.distance?.text ?? null,
              duration_seconds: sumValues(legs.map((leg) => leg.duration?.value)),
              duration_text: soleLeg?.duration?.text ?? null,
              overview_polyline: route.overview_polyline?.points ?? null,
              steps,
            },
          ];
        });

        if (routes.length === 0) {
          throw new NeshanError(
            "Neshan returned no usable routes. Check that origin and destination are inside Iran and reachable by road, then retry.",
          );
        }

        return ok({
          source: sourceLabel("Neshan Directions API v4", DIRECTION_ENDPOINT),
          retrieved_at: response.retrieved_at,
          cached: response.cached,
          query: {
            origin: originPoint,
            destination: destinationPoint,
            vehicle,
            alternatives,
          },
          route_count: routes.length,
          routes,
        });
      } catch (error) {
        return fail(error);
      }
    },
  );

  server.registerTool(
    "neshan_distance_matrix",
    {
      title: "Distance and duration matrix (Neshan)",
      description:
        "Compute live-traffic travel distance and duration for every origin/destination pair. Accepts up to 25 origins and 25 destinations. Read-only, no side effects. Persian example: زمان و مسافت بین چند مبدأ و مقصد را حساب می‌کند.",
      inputSchema: {
        origins: z
          .array(locationSchema)
          .min(1, "origins must contain at least one point")
          .max(25, "origins supports at most 25 points")
          .describe('Origin points, each a "lat,lng" string or {lat,lng}.'),
        destinations: z
          .array(locationSchema)
          .min(1, "destinations must contain at least one point")
          .max(25, "destinations supports at most 25 points")
          .describe('Destination points, each a "lat,lng" string or {lat,lng}.'),
        vehicle: z
          .enum(["car", "motorcycle"])
          .default("car")
          .describe("Vehicle type. Neshan supports car and motorcycle."),
      },
    },
    async ({ origins, destinations, vehicle }) => {
      try {
        const apiKey = requireApiKey();
        const originPoints = origins.map((value, index) => parseLatLng(value, `origins[${index}]`));
        const destinationPoints = destinations.map((value, index) =>
          parseLatLng(value, `destinations[${index}]`),
        );

        const response = await fetchJson<MatrixResponse>(
          "/v1/distance-matrix",
          {
            type: vehicle,
            origins: originPoints.map(formatLatLng).join("|"),
            destinations: destinationPoints.map(formatLatLng).join("|"),
          },
          apiKey,
        );

        const rawRows = Array.isArray(response.data.rows) ? response.data.rows : [];
        if (rawRows.length === 0) {
          throw new NeshanError(
            "Neshan returned an empty distance matrix. Check the coordinates and retry.",
          );
        }

        const matrix = rawRows.map((row, originIndex) => {
          const originPoint = originPoints[originIndex];
          const elements = Array.isArray(row.elements) ? row.elements : [];
          return {
            origin_index: originIndex,
            origin: originPoint === undefined ? null : formatLatLng(originPoint),
            elements: elements.map((element, destinationIndex) => {
              const destinationPoint = destinationPoints[destinationIndex];
              return {
                destination_index: destinationIndex,
                destination: destinationPoint === undefined ? null : formatLatLng(destinationPoint),
                status: element.status ?? null,
                distance_meters: element.distance?.value ?? null,
                distance_text: element.distance?.text ?? null,
                duration_seconds: element.duration?.value ?? null,
                duration_text: element.duration?.text ?? null,
              };
            }),
          };
        });

        return ok({
          source: sourceLabel("Neshan Distance Matrix API v1", MATRIX_ENDPOINT),
          retrieved_at: response.retrieved_at,
          cached: response.cached,
          query: {
            origins: originPoints,
            destinations: destinationPoints,
            vehicle,
          },
          origin_addresses: response.data.origin_addresses ?? null,
          destination_addresses: response.data.destination_addresses ?? null,
          matrix,
        });
      } catch (error) {
        return fail(error);
      }
    },
  );

  server.registerTool(
    "neshan_search_places",
    {
      title: "Search places and landmarks (Neshan)",
      description:
        "Search streets, places, and businesses around a center point. When radius is set, results outside that straight-line radius are filtered out locally because the Neshan search endpoint has no radius parameter. The search service may need to be enabled for your key through a Neshan support ticket. Read-only, no side effects. Persian example: «میدان تجریش» را نزدیک مختصات داده‌شده جستجو می‌کند.",
      inputSchema: {
        term: z
          .string()
          .trim()
          .min(1, "term must not be empty")
          .describe("Search text such as a place name, street, or business. Persian or English."),
        center: locationSchema
          .optional()
          .describe(
            "Optional search center. Defaults to central Tehran (35.6892,51.3890) because Neshan search requires a reference point.",
          ),
        radius: z
          .number()
          .int()
          .min(1, "radius must be at least 1 metre")
          .max(50_000, "radius supports at most 50,000 metres")
          .optional()
          .describe(
            "Optional straight-line radius in metres. Applied locally to the returned items; it is not a Neshan API parameter.",
          ),
      },
    },
    async ({ term, center, radius }) => {
      try {
        const apiKey = requireApiKey();
        const centerPoint = center === undefined ? DEFAULT_CENTER : parseLatLng(center, "center");

        const response = await fetchJson<SearchResponse>(
          "/v3/search",
          {
            q: JSON.stringify({
              term,
              center: {
                latitude: centerPoint.lat,
                longitude: centerPoint.lng,
              },
            }),
          },
          apiKey,
        );

        const items = Array.isArray(response.data.items) ? response.data.items : [];

        const results = items.map((item) => {
          const x = item.location?.x;
          const y = item.location?.y;
          const latitude = typeof y === "number" && Number.isFinite(y) ? y : null;
          const longitude = typeof x === "number" && Number.isFinite(x) ? x : null;
          const location = latitude !== null && longitude !== null ? { latitude, longitude } : null;
          const distanceMeters =
            location === null
              ? null
              : haversineMeters(centerPoint, {
                  lat: location.latitude,
                  lng: location.longitude,
                });

          return {
            title: item.title ?? null,
            address: item.address ?? null,
            category: item.category ?? null,
            type: item.type ?? null,
            region: item.region ?? null,
            neighbourhood: item.neighbourhood ?? null,
            location,
            distance_meters: distanceMeters,
            poiHash: item.poiHash ?? null,
          };
        });

        const filtered =
          radius === undefined
            ? results
            : results.filter(
                (result) => result.distance_meters !== null && result.distance_meters <= radius,
              );

        return ok({
          source: sourceLabel("Neshan Search API v3", SEARCH_ENDPOINT),
          retrieved_at: response.retrieved_at,
          cached: response.cached,
          query: {
            term,
            center: centerPoint,
            center_defaulted: center === undefined,
            radius_meters: radius ?? null,
          },
          count: typeof response.data.count === "number" ? response.data.count : results.length,
          returned: filtered.length,
          radius_filter_applied: radius !== undefined,
          radius_note:
            radius === undefined
              ? null
              : "Neshan search has no radius parameter; results farther than radius metres from center were filtered out locally.",
          results: filtered,
        });
      } catch (error) {
        return fail(error);
      }
    },
  );
}
