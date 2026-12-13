import { describe, expect, it } from "vitest";
import { MockTapsiAdapter } from "../src/adapters/mock.js";

const origin = { lat: 35.8045, lng: 51.4339, label: "Tajrish" };
const destination = { lat: 35.6997, lng: 51.338, label: "Azadi Tower" };

function setup(options: { loggedIn?: boolean } = {}) {
  let now = 1_700_000_000_000;
  const adapter = new MockTapsiAdapter({
    speed: 1,
    now: () => now,
    random: () => 0.5,
    ...(options.loggedIn !== undefined && { loggedIn: options.loggedIn }),
  });
  return { adapter, advance: (seconds: number) => (now += seconds * 1000) };
}

describe("mock Tapsi adapter", () => {
  it("returns one quote per service and expires quotes", async () => {
    const { adapter, advance } = setup();
    const quotes = await adapter.getQuotes(origin, destination, ["STANDARD", "PLUS"]);

    expect(quotes.map((quote) => quote.serviceKey)).toEqual(["STANDARD", "PLUS"]);
    expect(quotes[0]?.priceToman).toBeGreaterThan(0);
    expect(quotes[1]?.priceToman).toBeGreaterThan(quotes[0]?.priceToman ?? 0);
    expect(quotes[0]?.expiresAt).toMatch(/^\d{4}-\d{2}-\d{2}T/);
    expect(quotes[0]?.pickupEtaMinutes).toBeGreaterThan(0);
    expect(quotes[0]?.tripMinutes).toBeGreaterThan(0);

    advance(301);
    await expect(adapter.requestRide(quotes[0]!.quoteId)).rejects.toThrow(/expired/);
  });

  it("moves a ride through searching, assigned, arrived, on trip and completed", async () => {
    const { adapter, advance } = setup();
    const [quote] = await adapter.getQuotes(origin, destination, ["STANDARD"]);
    const ride = await adapter.requestRide(quote!.quoteId);

    expect(ride.status).toBe("searching");
    expect(ride.driver).toBeUndefined();

    advance(16);
    let current = (await adapter.getRide(ride.rideId))!;
    expect(current.status).toBe("driver_assigned");
    expect(current.driver?.plate).toBeTruthy();

    advance((quote!.pickupEtaMinutes ?? 0) * 60);
    current = (await adapter.getRide(ride.rideId))!;
    expect(current.status).toBe("driver_arrived");

    advance(46);
    current = (await adapter.getRide(ride.rideId))!;
    expect(current.status).toBe("on_trip");

    advance((quote!.tripMinutes ?? 0) * 60);
    current = (await adapter.getRide(ride.rideId))!;
    expect(current.status).toBe("completed");
    expect(await adapter.getActiveRide()).toBeUndefined();
  });

  it("books a quote once and allows one active ride", async () => {
    const { adapter } = setup();
    const [first, second] = await adapter.getQuotes(origin, destination, ["STANDARD", "PLUS"]);

    await adapter.requestRide(first!.quoteId);
    await expect(adapter.requestRide(first!.quoteId)).rejects.toThrow(/unknown or expired/);
    await expect(adapter.requestRide(second!.quoteId)).rejects.toThrow(/active Tapsi ride/);
  });

  it("cancels free early, charges a fee later, and refuses an on-trip cancel", async () => {
    const { adapter, advance } = setup();

    const [earlyQuote] = await adapter.getQuotes(origin, destination, ["STANDARD"]);
    const early = await adapter.requestRide(earlyQuote!.quoteId);
    advance(60);
    const free = await adapter.cancelRide(early.rideId);
    expect(free.feeToman).toBe(0);
    expect(free.ride.status).toBe("cancelled");
    await expect(adapter.cancelRide(early.rideId)).rejects.toThrow(/cancelled/);

    const [lateQuote] = await adapter.getQuotes(origin, destination, ["STANDARD"]);
    const late = await adapter.requestRide(lateQuote!.quoteId);
    advance(20 + 150);
    const charged = await adapter.cancelRide(late.rideId, "changed plans");
    expect(charged.feeToman).toBe(15_000);
    expect(charged.feeReported).toBe(true);
    expect(charged.ride.cancellationReason).toBe("changed plans");

    const [tripQuote] = await adapter.getQuotes(origin, destination, ["STANDARD"]);
    const trip = await adapter.requestRide(tripQuote!.quoteId);
    advance(16 + (tripQuote!.pickupEtaMinutes ?? 0) * 60 + 46);
    await expect(adapter.cancelRide(trip.rideId)).rejects.toThrow(/on the trip/);
  });

  it("requires a signed-in mock session", async () => {
    const { adapter } = setup();
    expect(adapter.isLoggedIn()).toBe(true);

    await adapter.logout();
    expect(adapter.isLoggedIn()).toBe(false);
    await expect(adapter.getQuotes(origin, destination)).rejects.toThrow(/Not signed in/);

    await adapter.login();
    expect(adapter.isLoggedIn()).toBe(true);
    await expect(adapter.getQuotes(origin, destination)).resolves.toHaveLength(4);
  });

  it("lists ride history newest first", async () => {
    const { adapter } = setup();
    const [quote] = await adapter.getQuotes(origin, destination, ["STANDARD"]);
    const ride = await adapter.requestRide(quote!.quoteId);
    await adapter.cancelRide(ride.rideId, "test");

    const rides = await adapter.listRides(10);
    expect(rides).toHaveLength(1);
    expect(rides[0]?.status).toBe("cancelled");
  });
});
