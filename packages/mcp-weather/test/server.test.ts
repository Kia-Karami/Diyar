import { readFileSync } from "node:fs";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clearCache } from "../src/client.js";
import { createServer } from "../src/index.js";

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
  vi.unstubAllGlobals();
});

async function connect(): Promise<{
  client: Client;
  disconnect: () => Promise<void>;
}> {
  const server = createServer();
  const client = new Client({ name: "diyar-test", version: "0.0.0" });
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();

  await server.connect(serverTransport);
  await client.connect(clientTransport);

  return {
    client,
    disconnect: async () => {
      await client.close();
      await server.close();
    },
  };
}

function textOf(result: Awaited<ReturnType<Client["callTool"]>>): string {
  const content = result.content as Array<{ type: string; text: string }>;
  const first = content[0];
  if (first === undefined) throw new Error("tool returned no content");
  return first.text;
}

describe("diyar-weather MCP server", () => {
  it("registers the three namespaced read-only tools", async () => {
    const { client, disconnect } = await connect();

    const listed = await client.listTools();
    expect(listed.tools.map((tool) => tool.name).sort()).toEqual([
      "weather_air_quality",
      "weather_current",
      "weather_forecast",
    ]);

    await disconnect();
  });

  it("returns current weather through the tool using a Persian city name", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(forecastFixture));
    const { client, disconnect } = await connect();

    const result = await client.callTool({
      name: "weather_current",
      arguments: { city: "تهران" },
    });

    expect(result.isError).toBeFalsy();
    const body = JSON.parse(textOf(result)) as {
      location: { name: string; name_fa: string };
      current: { temperature_c: number; date: string; jalali_date: string };
      source: string;
      retrieved_at: string;
    };

    expect(body.location.name).toBe("Tehran");
    expect(body.location.name_fa).toBe("تهران");
    expect(body.current.temperature_c).toBe(6.7);
    expect(body.current.date).toBe("2026-12-13");
    expect(body.current.jalali_date).toBe("1405-09-22");
    expect(body.source).toContain("api.open-meteo.com");
    expect(Number.isNaN(Date.parse(body.retrieved_at))).toBe(false);

    await disconnect();
  });

  it("returns a forecast through the tool using coordinates", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(forecastFixture));
    const { client, disconnect } = await connect();

    const result = await client.callTool({
      name: "weather_forecast",
      arguments: { latitude: 29.5918, longitude: 52.5837, days: 2 },
    });

    expect(result.isError).toBeFalsy();
    const body = JSON.parse(textOf(result)) as {
      location: { name: string | null };
      days: number;
      forecast: Array<{ date: string; jalali_date: string }>;
    };

    expect(body.location.name).toBeNull();
    expect(body.days).toBe(2);
    expect(body.forecast).toHaveLength(2);
    expect(body.forecast[0]?.date).toBe("2026-12-13");
    expect(body.forecast[0]?.jalali_date).toBe("1405-09-22");

    await disconnect();
  });

  it("returns air quality through the tool", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(airQualityFixture));
    const { client, disconnect } = await connect();

    const result = await client.callTool({
      name: "weather_air_quality",
      arguments: { city: "Mashhad" },
    });

    expect(result.isError).toBeFalsy();
    const body = JSON.parse(textOf(result)) as {
      current: { pm2_5_ug_m3: number; us_aqi: number; us_aqi_category: string };
    };

    expect(body.current.pm2_5_ug_m3).toBe(71);
    expect(body.current.us_aqi).toBe(150);
    expect(body.current.us_aqi_category).toBe("Unhealthy for sensitive groups");

    await disconnect();
  });

  it("returns an actionable error for an unknown city", async () => {
    const { client, disconnect } = await connect();

    const result = await client.callTool({
      name: "weather_current",
      arguments: { city: "Atlantis" },
    });

    expect(result.isError).toBe(true);
    const message = textOf(result);
    expect(message).toMatch(/^Error: /);
    expect(message).toContain("Atlantis");
    expect(message).toMatch(/latitude and longitude/);
    expect(fetchMock).not.toHaveBeenCalled();

    await disconnect();
  });
});
