import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { RealTapsiAdapter } from "../src/adapters/tapsi.js";
import { TapsiClient } from "../src/tapsi/client.js";

const origin = { lat: 35.8045, lng: 51.4339, label: "Tajrish" };
const destination = { lat: 35.6997, lng: 51.338, label: "Azadi" };

function jsonResponse(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", ...headers },
  });
}

function setup(): { adapter: RealTapsiAdapter; client: TapsiClient } {
  const file = join(mkdtempSync(join(tmpdir(), "diyar-tapsi-real-")), "auth.json");
  const client = new TapsiClient({ authFile: file });
  client.adoptSession({
    cookies: [{ name: "token", value: "test-token", domain: ".tapsi.cab", path: "/" }],
  });
  return { adapter: new RealTapsiAdapter(client), client };
}

function preview(services: unknown[] = [standardService(), plusService()]): unknown {
  return {
    token: "preview-token",
    ttl: 120,
    origin: { shortAddress: "Tajrish" },
    destinations: [{ shortAddress: "Azadi" }],
    tabs: [{ key: "CAR", items: services.map((service) => ({ service })) }],
  };
}

function standardService(extra: Record<string, unknown> = {}): unknown {
  return {
    key: "STANDARD",
    title: "Tapsi Standard",
    isAvailable: true,
    defaultPriceStep: 0,
    prices: [{ passengerShare: 85_000, discount: 5_000, numberOfPassengers: 1 }],
    pickupEtaMinutes: 4,
    tripMinutes: 25,
    ...extra,
  };
}

function plusService(): unknown {
  return {
    key: "PLUS",
    title: "Tapsi Plus",
    isAvailable: true,
    defaultPriceStep: 0,
    prices: [{ passengerShare: 120_000, discount: 0 }],
    pickupEtaMinutes: 6,
    tripMinutes: 25,
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("real Tapsi adapter (fixture-based, no live account)", () => {
  it("parses the v3.1 preview into one Toman quote per service", async () => {
    const { adapter } = setup();
    const mock = vi.fn().mockResolvedValueOnce(jsonResponse(preview()));
    vi.stubGlobal("fetch", mock);

    const quotes = await adapter.getQuotes(origin, destination);

    expect(quotes).toHaveLength(2);
    expect(quotes[0]).toMatchObject({
      serviceKey: "STANDARD",
      serviceName: "Tapsi Standard",
      priceToman: 85_000,
      discountToman: 5_000,
      pickupEtaMinutes: 4,
      tripMinutes: 25,
      etaSource: "service",
      origin: { label: "Tajrish" },
      destination: { label: "Azadi" },
    });
    expect(quotes[0]?.expiresAt).toMatch(/^\d{4}-\d{2}-\d{2}T/);
    expect(mock).toHaveBeenCalledTimes(1);
    const init = mock.mock.calls[0]?.[1] as RequestInit | undefined;
    expect(String(mock.mock.calls[0]?.[0])).toContain("/v3.1/ride/preview");
    expect(JSON.parse(String(init?.body))).toMatchObject({
      gateway: "CAB",
      initiatedVia: "WEB",
      metadata: { flowType: "ORIGIN_FIRST" },
    });
  });

  it("asks the transparency endpoint for a missing ETA", async () => {
    const { adapter } = setup();
    const mock = vi
      .fn()
      .mockResolvedValueOnce(
        jsonResponse(
          preview([
            {
              key: "STANDARD",
              title: "Tapsi Standard",
              isAvailable: true,
              prices: [{ passengerShare: 85_000 }],
            },
          ]),
        ),
      )
      .mockResolvedValueOnce(jsonResponse({ etaMinutes: 12 }));
    vi.stubGlobal("fetch", mock);

    const [quote] = await adapter.getQuotes(origin, destination);

    expect(quote?.tripMinutes).toBe(12);
    expect(quote?.etaSource).toBe("transparency");
    expect(mock).toHaveBeenCalledTimes(2);
    expect(String(mock.mock.calls[1]?.[0])).toContain(
      "/v3/ride/preview/transparency/STANDARD?previewToken=preview-token",
    );
  });

  it("books with the preview token and the chosen service key", async () => {
    const { adapter } = setup();
    const mock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse(preview()))
      .mockResolvedValueOnce(
        jsonResponse({
          rideRequest: {
            id: "ride-1",
            status: "FINDING_DRIVER",
            serviceKey: "STANDARD",
            passengerShare: 85_000,
            origin,
            destinations: [destination],
          },
        }),
      );
    vi.stubGlobal("fetch", mock);

    const [quote] = await adapter.getQuotes(origin, destination);
    const ride = await adapter.requestRide(quote!.quoteId);

    expect(ride).toMatchObject({
      rideId: "ride-1",
      status: "searching",
      serviceKey: "STANDARD",
      priceToman: 85_000,
    });
    const bookingUrl = String(mock.mock.calls[1]?.[0]);
    expect(bookingUrl).toContain("/v3/ride-request/STANDARD/request");
    const init = mock.mock.calls[1]?.[1] as RequestInit | undefined;
    expect(JSON.parse(String(init?.body))).toMatchObject({
      previewToken: "preview-token",
      gateway: "CAB",
      serviceOptions: { needTrunk: false, silentMode: false },
    });
  });

  it("does not retry a booking on 5xx and consumes the quote", async () => {
    const { adapter } = setup();
    const mock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse(preview()))
      .mockResolvedValueOnce(jsonResponse({ result: "ERR", data: { message: "boom" } }, 500));
    vi.stubGlobal("fetch", mock);

    const [quote] = await adapter.getQuotes(origin, destination);
    expect(mock).toHaveBeenCalledTimes(1);

    await expect(adapter.requestRide(quote!.quoteId)).rejects.toThrow(/Do NOT retry automatically/);
    expect(mock).toHaveBeenCalledTimes(2);

    await expect(adapter.requestRide(quote!.quoteId)).rejects.toThrow(/unknown or expired/);
    expect(mock).toHaveBeenCalledTimes(2);
  });

  it("parses status, driver, car, plate and ETA", async () => {
    const { adapter } = setup();
    const mock = vi.fn().mockResolvedValueOnce(
      jsonResponse({
        ride: {
          id: "ride-2",
          status: "DRIVER_ASSIGNED",
          serviceKey: "STANDARD",
          passengerShare: 85_000,
          driverArrivalEstimation: 4,
          origin,
          destinations: [destination],
          driver: {
            profile: { firstName: "Ali", lastName: "Rezaei", rate: 4.9 },
            vehicle: {
              color: "white",
              model: "Peugeot 206",
              plateNumber: {
                type: "NORMAL",
                payload: { firstPart: "12", secondPart: "345", letter: "ب", provinceCode: "67" },
              },
            },
            location: { latitude: 35.7, longitude: 51.4 },
          },
        },
      }),
    );
    vi.stubGlobal("fetch", mock);

    const ride = await adapter.getRide("ride-2");

    expect(ride).toMatchObject({
      rideId: "ride-2",
      status: "driver_assigned",
      pickupEtaMinutes: 4,
      driver: {
        name: "Ali Rezaei",
        rating: 4.9,
        car: "white Peugeot 206",
        color: "white",
      },
    });
    expect(ride?.driver?.plate).toContain("12 ب 345");
    expect(ride?.driver?.plate).toContain("ایران 67");
  });

  it("does not retry a cancellation on 5xx", async () => {
    const { adapter } = setup();
    const mock = vi
      .fn()
      .mockResolvedValueOnce(
        jsonResponse({
          ride: {
            id: "ride-3",
            status: "DRIVER_ASSIGNED",
            serviceKey: "STANDARD",
            origin,
            destinations: [destination],
          },
        }),
      )
      .mockResolvedValueOnce(jsonResponse({ result: "ERR", data: { message: "boom" } }, 500));
    vi.stubGlobal("fetch", mock);

    await expect(adapter.cancelRide("ride-3")).rejects.toThrow(/Do NOT retry automatically/);
    expect(mock).toHaveBeenCalledTimes(2);
    expect(String(mock.mock.calls[1]?.[0])).toContain("/v2/ride/ride-3");
    expect((mock.mock.calls[1]?.[1] as RequestInit | undefined)?.method).toBe("DELETE");
  });

  it("reports a cancellation fee when Tapsi sends one", async () => {
    const { adapter } = setup();
    const mock = vi
      .fn()
      .mockResolvedValueOnce(
        jsonResponse({
          ride: {
            id: "ride-4",
            status: "DRIVER_ASSIGNED",
            serviceKey: "STANDARD",
            origin,
            destinations: [destination],
          },
        }),
      )
      .mockResolvedValueOnce(
        jsonResponse({ reasons: [{ code: "CHANGED_MIND", title: "changed plans" }] }),
      )
      .mockResolvedValueOnce(jsonResponse({ cancellationPenalty: 15_000 }))
      .mockResolvedValueOnce(
        jsonResponse({
          ride: { id: "ride-4", status: "CANCELED", serviceKey: "STANDARD" },
        }),
      );
    vi.stubGlobal("fetch", mock);

    const result = await adapter.cancelRide("ride-4", "changed plans");

    expect(result.feeToman).toBe(15_000);
    expect(result.feeReported).toBe(true);
    expect(result.ride.status).toBe("cancelled");
    expect(result.ride.cancellationReason).toBe("changed plans");
    expect(mock).toHaveBeenCalledTimes(4);
    expect(String(mock.mock.calls[2]?.[0])).toContain("/v2/ride/ride-4");
    const deleteInit = mock.mock.calls[2]?.[1] as RequestInit | undefined;
    expect(JSON.parse(String(deleteInit?.body))).toEqual({
      cancellationReason: { code: "CHANGED_MIND", title: "changed plans" },
    });
  });

  it("parses ride history", async () => {
    const { adapter } = setup();
    const mock = vi.fn().mockResolvedValueOnce(
      jsonResponse({
        rides: [
          {
            id: "ride-old",
            status: "FINISHED",
            serviceKey: "STANDARD",
            passengerShare: 70_000,
            createdAt: 1_700_000_000_000,
            origin: { shortAddress: "Tajrish", location: origin },
            destinations: [{ shortAddress: "Azadi", location: destination }],
          },
        ],
      }),
    );
    vi.stubGlobal("fetch", mock);

    const rides = await adapter.listRides(5);

    expect(rides).toHaveLength(1);
    expect(rides[0]).toMatchObject({
      rideId: "ride-old",
      status: "completed",
      priceToman: 70_000,
      origin: { label: "Tajrish" },
      destination: { label: "Azadi" },
    });
    expect(String(mock.mock.calls[0]?.[0])).toContain(
      "/v2.3/ride/history?limit=5&page=1&gateway=CAB&statuses=FINISHED,CANCELED",
    );
  });
});
