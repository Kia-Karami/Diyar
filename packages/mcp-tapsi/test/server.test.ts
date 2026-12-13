import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { describe, expect, it } from "vitest";
import { MockTapsiAdapter } from "../src/adapters/mock.js";
import { createServer } from "../src/server.js";

interface CallResult {
  text: string;
  isError: boolean;
}

async function connect(
  options: {
    now?: () => number;
    random?: () => number;
    speed?: number;
  } = {},
) {
  const adapter = new MockTapsiAdapter({
    speed: options.speed ?? 1,
    random: options.random ?? (() => 0.5),
    ...(options.now !== undefined && { now: options.now }),
  });
  const server = createServer(adapter);
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: "diyar-tapsi-test", version: "0.0.0" });
  await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);

  const call = async (name: string, args: Record<string, unknown> = {}): Promise<CallResult> => {
    const result = (await client.callTool({ name, arguments: args })) as {
      content: Array<{ type: string; text?: string }>;
      isError?: boolean;
    };
    const text = result.content.map((block) => block.text ?? "").join("");
    return { text, isError: result.isError === true };
  };

  const payload = (result: CallResult): Record<string, unknown> => {
    const start = result.text.lastIndexOf("\n\n");
    return JSON.parse(start === -1 ? "{}" : result.text.slice(start + 2)) as Record<
      string,
      unknown
    >;
  };

  return { client, call, payload };
}

const origin = "35.8045,51.4339";
const destination = "35.6997,51.338";

describe("diyar-tapsi server", () => {
  it("lists all eight Tapsi tools", async () => {
    const { client } = await connect();
    const names = (await client.listTools()).tools.map((tool) => tool.name).sort();
    expect(names).toEqual([
      "tapsi_cancel_ride",
      "tapsi_get_quotes",
      "tapsi_get_ride_status",
      "tapsi_list_rides",
      "tapsi_login",
      "tapsi_login_status",
      "tapsi_logout",
      "tapsi_request_ride",
    ]);
  });

  it("handles mock login, logout and login status", async () => {
    const { call, payload } = await connect();

    const initial = await call("tapsi_login_status");
    expect(initial.isError).toBe(false);
    expect(initial.text).toMatch(/signed in/);
    expect(payload(initial).logged_in).toBe(true);

    const loggedOut = await call("tapsi_logout");
    expect(loggedOut.isError).toBe(false);
    expect(payload(loggedOut).logged_in).toBe(false);

    const blocked = await call("tapsi_get_quotes", { origin, destination });
    expect(blocked.isError).toBe(true);
    expect(blocked.text).toMatch(/Not signed in/);

    const loggedIn = await call("tapsi_login");
    expect(loggedIn.isError).toBe(false);
    expect(payload(loggedIn).logged_in).toBe(true);
  });

  it("quotes, refuses a price mismatch, books once, tracks and cancels", async () => {
    const { call, payload } = await connect();

    const quotes = await call("tapsi_get_quotes", { origin, destination });
    expect(quotes.isError).toBe(false);
    const quoteData = payload(quotes) as {
      quotes: Array<{ quote_id: string; price_toman: number; service_key: string }>;
    };
    expect(quoteData.quotes.length).toBeGreaterThan(0);
    const chosen = quoteData.quotes[0]!;

    const mismatch = await call("tapsi_request_ride", {
      quote_id: chosen.quote_id,
      confirmed_price_toman: chosen.price_toman + 1_000,
    });
    expect(mismatch.isError).toBe(true);
    expect(mismatch.text).toMatch(/Price mismatch.*Nothing was booked/);

    const booked = await call("tapsi_request_ride", {
      quote_id: chosen.quote_id,
      confirmed_price_toman: chosen.price_toman,
    });
    expect(booked.isError).toBe(false);
    expect(booked.text).toMatch(/looking for a driver/);
    const rideId = String(payload(booked).ride_id);
    expect(rideId).toMatch(/^r_/);

    const status = await call("tapsi_get_ride_status", { ride_id: rideId });
    expect(status.isError).toBe(false);
    expect(status.text).toMatch(/looking for a driver/);

    const defaultStatus = await call("tapsi_get_ride_status");
    expect(defaultStatus.isError).toBe(false);
    expect(defaultStatus.text).toMatch(new RegExp(rideId));

    const unconfirmed = await call("tapsi_cancel_ride", { ride_id: rideId, confirm: false });
    expect(unconfirmed.isError).toBe(true);
    expect(unconfirmed.text).toMatch(/confirm: true/);

    const cancelled = await call("tapsi_cancel_ride", {
      ride_id: rideId,
      confirm: true,
      reason: "test",
    });
    expect(cancelled.isError).toBe(false);
    expect(cancelled.text).toMatch(/cancelled/);
    expect(payload(cancelled).fee_reported).toBe(true);

    const history = await call("tapsi_list_rides");
    expect(history.isError).toBe(false);
    expect((payload(history).rides as unknown[]).length).toBe(1);
  });

  it("rejects an expired quote", async () => {
    let now = 1_700_000_000_000;
    const { call, payload } = await connect({ now: () => now });
    const quotes = await call("tapsi_get_quotes", { origin, destination });
    const chosen = (payload(quotes) as { quotes: Array<{ quote_id: string; price_toman: number }> })
      .quotes[0]!;

    now += 301_000;
    const expired = await call("tapsi_request_ride", {
      quote_id: chosen.quote_id,
      confirmed_price_toman: chosen.price_toman,
    });
    expect(expired.isError).toBe(true);
    expect(expired.text).toMatch(/unknown or expired/);
  });

  it("rejects malformed coordinates before calling the backend", async () => {
    const { call } = await connect();
    const bad = await call("tapsi_get_quotes", { origin: "not-a-point", destination });
    expect(bad.isError).toBe(true);
    expect(bad.text).toMatch(/lat,lng/);
  });
});
