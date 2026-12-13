/* eslint-disable @typescript-eslint/no-explicit-any -- API payloads in tests have varied shapes */
import { readFileSync } from "node:fs";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clearCache } from "../src/client.js";
import { createServer } from "../src/index.js";

function readFixture(name: string): unknown {
  return JSON.parse(
    readFileSync(new URL(`./fixtures/${name}`, import.meta.url), "utf8"),
  ) as unknown;
}

const fixtures = {
  geocoding: readFixture("geocoding.json"),
  reverse: readFixture("reverse.json"),
  direction: readFixture("direction.json"),
  matrix: readFixture("distance-matrix.json"),
  search: readFixture("search.json"),
};

interface ToolCallResult {
  text: string;
  isError: boolean;
}

async function withClient<T>(action: (client: Client) => Promise<T>): Promise<T> {
  const server = createServer();
  const client = new Client({ name: "diyar-neshan-test", version: "0.0.0" });
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();

  await server.connect(serverTransport);
  await client.connect(clientTransport);

  try {
    return await action(client);
  } finally {
    await client.close();
    await server.close();
  }
}

async function callTool(name: string, args: Record<string, unknown>): Promise<ToolCallResult> {
  return withClient(async (client) => {
    const result = await client.callTool({ name, arguments: args });
    const text = result.content.map((block) => (block.type === "text" ? block.text : "")).join("");
    return { text, isError: result.isError === true };
  });
}

async function listToolNames(): Promise<string[]> {
  return withClient(async (client) => {
    const listed = await client.listTools();
    return listed.tools.map((tool) => tool.name);
  });
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function installFetch(...responses: Response[]): ReturnType<typeof vi.fn> {
  const mock = vi.fn();
  for (const response of responses) {
    mock.mockResolvedValueOnce(response);
  }
  mock.mockResolvedValue(responses[responses.length - 1] ?? jsonResponse({}));
  vi.stubGlobal("fetch", mock);
  return mock;
}

function parsePayload(text: string): Record<string, any> {
  return JSON.parse(text) as Record<string, any>;
}

beforeEach(() => {
  clearCache();
  vi.stubEnv("NESHAN_API_KEY", "test-api-key");
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("diyar-neshan server", () => {
  it("lists the five read-only Neshan tools", async () => {
    const names = await listToolNames();
    expect(names.sort()).toEqual(
      [
        "neshan_distance_matrix",
        "neshan_geocode",
        "neshan_reverse_geocode",
        "neshan_route",
        "neshan_search_places",
      ].sort(),
    );
  });

  it("geocodes an address and enriches the top result with a formatted address", async () => {
    const mock = installFetch(jsonResponse(fixtures.geocoding), jsonResponse(fixtures.reverse));

    const result = await callTool("neshan_geocode", {
      address: "تهران میدان آزادی",
    });

    expect(result.isError).toBe(false);
    const payload = parsePayload(result.text);
    expect(payload.source).toContain("Neshan");
    expect(payload.source).toContain("/geocoding/v1");
    expect(payload.retrieved_at).toMatch(/^\d{4}-\d{2}-\d{2}T/);
    expect(payload.location).toEqual({
      latitude: 35.6997,
      longitude: 51.338,
    });
    expect(payload.formatted_address).toBe(
      (fixtures.reverse as { formatted_address: string }).formatted_address,
    );
    expect(payload.components.province).toBe("تهران");
    expect(payload.results).toHaveLength(2);
    expect(payload.formatted_address_note).toBeUndefined();
    expect(mock).toHaveBeenCalledTimes(2);

    const firstUrl = String(mock.mock.calls[0]?.[0]);
    expect(firstUrl).toContain("https://api.neshan.org/geocoding/v1?json=");
    const init = mock.mock.calls[0]?.[1] as RequestInit | undefined;
    expect((init?.headers as Record<string, string>)["Api-Key"]).toBe("test-api-key");
  });

  it("reverse geocodes a 'lat,lng' string", async () => {
    const mock = installFetch(jsonResponse(fixtures.reverse));

    const result = await callTool("neshan_reverse_geocode", {
      location: "35.6997,51.338",
    });

    expect(result.isError).toBe(false);
    const payload = parsePayload(result.text);
    expect(payload.formatted_address).toContain("میدان آزادی");
    expect(payload.city).toBe("تهران");
    expect(payload.query).toEqual({ lat: 35.6997, lng: 51.338 });
    expect(payload.source).toContain("/v5/reverse");
    expect(String(mock.mock.calls[0]?.[0])).toContain("https://api.neshan.org/v5/reverse?");
  });

  it("reverse geocodes separate lat and lng numbers", async () => {
    installFetch(jsonResponse(fixtures.reverse));

    const result = await callTool("neshan_reverse_geocode", {
      lat: 35.6997,
      lng: 51.338,
    });

    expect(result.isError).toBe(false);
    expect(parsePayload(result.text).formatted_address).toBe(
      (fixtures.reverse as { formatted_address: string }).formatted_address,
    );
  });

  it("routes between two points and normalises distance, duration and steps", async () => {
    const mock = installFetch(jsonResponse(fixtures.direction));

    const result = await callTool("neshan_route", {
      origin: "35.6997,51.338",
      destination: { lat: 35.7448, lng: 51.3753 },
      vehicle: "car",
      alternatives: true,
    });

    expect(result.isError).toBe(false);
    const payload = parsePayload(result.text);
    expect(payload.source).toContain("/v4/direction");
    expect(payload.route_count).toBe(1);
    expect(payload.routes[0].distance_meters).toBe(8998);
    expect(payload.routes[0].duration_seconds).toBe(2012);
    expect(payload.routes[0].distance_text).toBe("۹ کیلومتر");
    expect(payload.routes[0].steps).toHaveLength(2);
    expect(payload.routes[0].steps[0].instruction).toContain("عضدی جنوبی");
    expect(payload.routes[0].steps[0].start_location).toEqual({
      longitude: 51.344035,
      latitude: 35.695452,
    });

    const url = String(mock.mock.calls[0]?.[0]);
    expect(url).toContain("https://api.neshan.org/v4/direction?");
    expect(url).toContain("type=car");
    expect(url).toContain("alternative=true");
    expect(url).toContain("origin=35.6997%2C51.338");
  });

  it("builds a distance matrix and keeps per-element NoRoute status", async () => {
    const mock = installFetch(jsonResponse(fixtures.matrix));

    const result = await callTool("neshan_distance_matrix", {
      origins: ["35.7,51.4", "35.71,51.41"],
      destinations: [
        { lat: 35.8, lng: 51.5 },
        { lat: 35.81, lng: 51.51 },
      ],
      vehicle: "motorcycle",
    });

    expect(result.isError).toBe(false);
    const payload = parsePayload(result.text);
    expect(payload.source).toContain("/v1/distance-matrix");
    expect(payload.matrix).toHaveLength(2);
    expect(payload.matrix[0].elements[0].distance_meters).toBe(8332);
    expect(payload.matrix[1].elements[1].status).toBe("NoRoute");
    expect(payload.matrix[1].elements[1].distance_meters).toBeNull();

    const url = String(mock.mock.calls[0]?.[0]);
    expect(url).toContain("type=motorcycle");
    expect(url).toContain("%7C");
  });

  it("searches places and filters locally by radius", async () => {
    installFetch(jsonResponse(fixtures.search));

    const result = await callTool("neshan_search_places", {
      term: "میدان تجریش",
      center: "35.807,51.4288",
      radius: 1000,
    });

    expect(result.isError).toBe(false);
    const payload = parsePayload(result.text);
    expect(payload.source).toContain("/v3/search");
    expect(payload.radius_filter_applied).toBe(true);
    expect(payload.returned).toBe(2);
    expect(payload.results).toHaveLength(2);
    expect(payload.results[0].title).toBe("میدان تجریش");
    expect(payload.results[0].distance_meters).toBeLessThan(1000);
  });

  it("uses the documented default center when search center is omitted", async () => {
    installFetch(jsonResponse(fixtures.search));

    const result = await callTool("neshan_search_places", {
      term: "میدان تجریش",
    });

    expect(result.isError).toBe(false);
    const payload = parsePayload(result.text);
    expect(payload.query.center_defaulted).toBe(true);
    expect(payload.query.center).toEqual({ lat: 35.6892, lng: 51.389 });
    expect(payload.radius_filter_applied).toBe(false);
    expect(payload.returned).toBe(3);
  });

  it("caches identical GET responses for 60 seconds", async () => {
    const mock = installFetch(jsonResponse(fixtures.reverse));

    const first = await callTool("neshan_reverse_geocode", {
      lat: 35.6997,
      lng: 51.338,
    });
    const second = await callTool("neshan_reverse_geocode", {
      lat: 35.6997,
      lng: 51.338,
    });

    expect(mock).toHaveBeenCalledTimes(1);
    const firstPayload = parsePayload(first.text);
    const secondPayload = parsePayload(second.text);
    expect(firstPayload.cached).toBe(false);
    expect(secondPayload.cached).toBe(true);
    expect(secondPayload.retrieved_at).toBe(firstPayload.retrieved_at);
  });

  it("returns an actionable error when NESHAN_API_KEY is missing", async () => {
    vi.stubEnv("NESHAN_API_KEY", "");
    const mock = vi.fn();
    vi.stubGlobal("fetch", mock);

    const result = await callTool("neshan_reverse_geocode", {
      lat: 35.6997,
      lng: 51.338,
    });

    expect(result.isError).toBe(true);
    expect(result.text).toContain("NESHAN_API_KEY");
    expect(result.text).toContain("https://platform.neshan.org/");
    expect(mock).not.toHaveBeenCalled();
  });

  it("handles HTTP 429 after retrying", async () => {
    const mock = vi.fn(() =>
      jsonResponse({ status: "ERROR", code: 482, message: "RateExceeded" }, 429),
    );
    vi.stubGlobal("fetch", mock);

    const result = await callTool("neshan_reverse_geocode", {
      lat: 35.6997,
      lng: 51.338,
    });

    expect(result.isError).toBe(true);
    expect(result.text).toContain("429");
    expect(result.text).toContain("rate limit");
    expect(mock).toHaveBeenCalledTimes(3);
  });

  it("handles HTTP 500 after retrying", async () => {
    const mock = vi.fn(() =>
      jsonResponse({ status: "ERROR", code: 500, message: "GenericError" }, 500),
    );
    vi.stubGlobal("fetch", mock);

    const result = await callTool("neshan_reverse_geocode", {
      lat: 35.6997,
      lng: 51.338,
    });

    expect(result.isError).toBe(true);
    expect(result.text).toContain("500");
    expect(result.text).toContain("server error");
    expect(mock).toHaveBeenCalledTimes(3);
  });

  it("reports malformed JSON without inventing data", async () => {
    const mock = installFetch(
      new Response("this is not json", {
        status: 200,
        headers: { "content-type": "application/json" },
      }),
    );

    const result = await callTool("neshan_reverse_geocode", {
      lat: 35.6997,
      lng: 51.338,
    });

    expect(result.isError).toBe(true);
    expect(result.text.toLowerCase()).toContain("malformed json");
    expect(mock).toHaveBeenCalledTimes(1);
  });

  it("rejects invalid coordinate strings and out-of-range numbers", async () => {
    const mock = vi.fn();
    vi.stubGlobal("fetch", mock);

    const badString = await callTool("neshan_reverse_geocode", {
      location: "91,51",
    });
    expect(badString.isError).toBe(true);
    expect(badString.text).toContain("latitude 91 is out of range");

    const badNumber = await callTool("neshan_route", {
      origin: { lat: 35.7, lng: 200 },
      destination: "35.7448,51.3753",
    });
    expect(badNumber.isError).toBe(true);
    expect(badNumber.text).toContain("longitude 200 is out of range");

    const malformed = await callTool("neshan_reverse_geocode", {
      location: "not-coordinates",
    });
    expect(malformed.isError).toBe(true);
    expect(malformed.text).toContain("lat,lng");

    expect(mock).not.toHaveBeenCalled();
  });

  it("rejects empty text fields", async () => {
    const mock = vi.fn();
    vi.stubGlobal("fetch", mock);

    const result = await callTool("neshan_geocode", { address: "   " });

    expect(result.isError).toBe(true);
    expect(result.text.toLowerCase()).toContain("address");
    expect(mock).not.toHaveBeenCalled();
  });
});
