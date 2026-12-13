import { randomUUID } from "node:crypto";
import { haversineKm, lerpPoint, offsetPoint, roundPoint } from "../geo.js";
import type { CancelResult, Driver, LatLng, Point, Quote, Ride } from "../types.js";
import type { TapsiAdapter } from "./adapter.js";

/**
 * A simulated Tapsi. Quotes expire, a ride moves through searching ->
 * driver_assigned -> driver_arrived -> on_trip -> completed on a simulated
 * clock, and cancellation fees apply. Prices are rough Tehran-style Toman
 * numbers, not real Tapsi fares.
 */

interface ServiceSpec {
  name: string;
  base: number;
  perKm: number;
  perMin: number;
  speedFactor: number;
}

const SERVICES: Record<string, ServiceSpec> = {
  STANDARD: {
    name: "Tapsi Standard (تپسی معمولی)",
    base: 40_000,
    perKm: 12_000,
    perMin: 1_500,
    speedFactor: 1,
  },
  PLUS: {
    name: "Tapsi Plus (تپسی پلاس)",
    base: 55_000,
    perKm: 16_000,
    perMin: 2_000,
    speedFactor: 1,
  },
  TAPSI_MOTO: {
    name: "Tapsi Moto (تپسی موتو)",
    base: 20_000,
    perKm: 6_500,
    perMin: 800,
    speedFactor: 0.7,
  },
  ASSISTANT: {
    name: "Tapsi Assistant (تپسی دستیار)",
    base: 60_000,
    perKm: 18_000,
    perMin: 2_200,
    speedFactor: 1.1,
  },
};

const QUOTE_TTL_MS = 5 * 60_000;
const SEARCH_SEC = 15;
const WAIT_AT_PICKUP_SEC = 45;
const FREE_CANCEL_WINDOW_SEC = 120;
const CANCEL_FEE_TOMAN = 15_000;
const AVG_CITY_KMH = 22;

const NAMES = [
  "Reza Ahmadi",
  "Ali Karimi",
  "Mehdi Rostami",
  "Hossein Moradi",
  "Saeed Jafari",
  "Maryam Hosseini",
  "Zahra Rezaei",
  "Fatemeh Kazemi",
  "Sara Mohammadi",
];
const CARS = ["Peugeot 206", "Peugeot Pars", "Samand", "Kia Pride", "Tiba 2", "Dena"];
const PLUS_CARS = ["Toyota Camry", "Hyundai Sonata", "Peugeot 508", "Kia Optima"];
const BIKES = ["Honda 125", "Benelli 150", "Yamaha Nouvo"];
const COLORS = ["white", "silver", "black", "grey", "dark blue"];
const PLATE_LETTERS = ["ب", "ج", "د", "س", "ص", "ط", "ق", "ل", "م", "ن", "و", "ه", "ی"];

interface RideRecord {
  ride: Ride;
  quote: Quote;
  requestedAtMs: number;
  driverStart: LatLng;
  pickupSec: number;
  tripSec: number;
  cancelledAtMs?: number;
}

export interface MockOptions {
  /** Simulated seconds per real second. Default 10 (or TAPSI_MOCK_SPEED). */
  speed?: number;
  now?: () => number;
  random?: () => number;
  /** Start signed in? Default true, so the mock works out of the box. */
  loggedIn?: boolean;
}

export class MockTapsiAdapter implements TapsiAdapter {
  readonly name = "mock" as const;
  private readonly quotes = new Map<string, Quote>();
  private readonly rides = new Map<string, RideRecord>();
  private readonly speed: number;
  private readonly now: () => number;
  private readonly random: () => number;
  private loggedIn: boolean;

  constructor(opts: MockOptions = {}) {
    const configured = Number(process.env.TAPSI_MOCK_SPEED);
    this.speed = opts.speed ?? (Number.isFinite(configured) && configured > 0 ? configured : 10);
    this.now = opts.now ?? Date.now;
    this.random = opts.random ?? Math.random;
    this.loggedIn = opts.loggedIn ?? true;
  }

  isLoggedIn(): boolean {
    return this.loggedIn;
  }

  async login(): Promise<void> {
    this.loggedIn = true;
  }

  async logout(): Promise<void> {
    this.loggedIn = false;
  }

  async getQuotes(origin: Point, destination: Point, services?: string[]): Promise<Quote[]> {
    this.requireLogin();
    const straightKm = haversineKm(origin, destination);
    if (straightKm < 0.1) throw new Error("Pickup and destination are the same place.");
    if (straightKm > 150)
      throw new Error("Destination is too far for an in-city ride (over 150 km).");

    const all = Object.keys(SERVICES);
    const unknown = services?.filter((key) => SERVICES[key] === undefined) ?? [];
    if (unknown.length > 0) {
      throw new Error(`Unknown service(s): ${unknown.join(", ")}. Available: ${all.join(", ")}.`);
    }
    const wanted = services?.length ? services : all;
    const expiresAt = new Date(this.now() + QUOTE_TTL_MS).toISOString();

    return wanted.map((serviceKey) => {
      const spec = SERVICES[serviceKey];
      if (spec === undefined) throw new Error(`Unknown service ${serviceKey}.`);
      const { price, tripMinutes } = this.price(spec, origin, destination);
      const quote: Quote = {
        quoteId: `q_${randomUUID().slice(0, 8)}`,
        serviceKey,
        serviceName: spec.name,
        origin,
        destination,
        priceToman: price,
        discountToman: 0,
        pickupEtaMinutes: 2 + Math.floor(this.random() * 6),
        tripMinutes,
        etaSource: "mock",
        expiresAt,
      };
      this.quotes.set(quote.quoteId, quote);
      return quote;
    });
  }

  async getQuote(quoteId: string): Promise<Quote | undefined> {
    const quote = this.quotes.get(quoteId);
    if (quote === undefined || Date.parse(quote.expiresAt) <= this.now()) return undefined;
    return quote;
  }

  async requestRide(quoteId: string): Promise<Ride> {
    this.requireLogin();
    const quote = await this.getQuote(quoteId);
    if (quote === undefined) {
      throw new Error(
        `Quote ${quoteId} is unknown or expired. Call tapsi_get_quotes for a new quote and ask the user again. Nothing was booked.`,
      );
    }
    const active = await this.getActiveRide();
    if (active !== undefined) {
      throw new Error(
        `You already have an active Tapsi ride (${active.rideId}, ${active.status}). Finish or cancel it first.`,
      );
    }
    this.quotes.delete(quoteId);

    const pickupSec = (quote.pickupEtaMinutes ?? 4) * 60;
    const driverStart = offsetPoint(quote.origin, (pickupSec / 3600) * AVG_CITY_KMH, this.random);
    const record: RideRecord = {
      quote,
      requestedAtMs: this.now(),
      driverStart,
      pickupSec,
      tripSec: (quote.tripMinutes ?? 10) * 60,
      ride: {
        rideId: `r_${randomUUID().slice(0, 8)}`,
        status: "searching",
        serviceKey: quote.serviceKey,
        serviceName: quote.serviceName,
        origin: quote.origin,
        destination: quote.destination,
        priceToman: quote.priceToman,
        requestedAt: new Date(this.now()).toISOString(),
        driver: this.makeDriver(quote.serviceKey, driverStart),
      },
    };
    this.rides.set(record.ride.rideId, record);
    return this.snapshot(record);
  }

  async getRide(rideId: string): Promise<Ride | undefined> {
    this.requireLogin();
    const record = this.rides.get(rideId);
    return record === undefined ? undefined : this.snapshot(record);
  }

  async getActiveRide(): Promise<Ride | undefined> {
    this.requireLogin();
    for (const record of [...this.rides.values()].reverse()) {
      const ride = this.snapshot(record);
      if (isActive(ride.status)) return ride;
    }
    return undefined;
  }

  async cancelRide(rideId: string, reason?: string): Promise<CancelResult> {
    this.requireLogin();
    const record = this.rides.get(rideId);
    if (record === undefined) throw new Error(`No Tapsi ride with id ${rideId}.`);
    const ride = this.snapshot(record);
    if (!isActive(ride.status)) {
      throw new Error(`Ride ${rideId} is ${ride.status} and can't be cancelled.`);
    }
    if (ride.status === "on_trip") {
      throw new Error("You're already on the trip; ask the driver to stop instead of cancelling.");
    }

    const simulated = this.simElapsed(record);
    const sinceAssigned = simulated - SEARCH_SEC;
    const fee =
      ride.status === "searching" || sinceAssigned <= FREE_CANCEL_WINDOW_SEC ? 0 : CANCEL_FEE_TOMAN;

    record.cancelledAtMs = this.now();
    record.ride.cancellationFeeToman = fee;
    if (reason !== undefined) record.ride.cancellationReason = reason;
    return { ride: this.snapshot(record), feeToman: fee, feeReported: true };
  }

  async listRides(limit: number): Promise<Ride[]> {
    this.requireLogin();
    return [...this.rides.values()]
      .reverse()
      .slice(0, limit)
      .map((record) => this.snapshot(record));
  }

  private requireLogin(): void {
    if (!this.loggedIn) {
      throw new Error("Not signed in to Tapsi. Call tapsi_login first.");
    }
  }

  /** Longer trips use highways, so the average speed rises with distance (22 -> 60 km/h). */
  private price(spec: ServiceSpec, a: LatLng, b: LatLng): { price: number; tripMinutes: number } {
    const roadKm = haversineKm(a, b) * 1.3;
    const kmh = Math.min(60, AVG_CITY_KMH + roadKm * 0.6);
    const tripMinutes = Math.max(3, Math.round((roadKm / kmh) * 60 * spec.speedFactor));
    const raw = spec.base + spec.perKm * roadKm + spec.perMin * tripMinutes;
    return { price: Math.round(raw / 1000) * 1000, tripMinutes };
  }

  private simElapsed(record: RideRecord, atMs = this.now()): number {
    return ((atMs - record.requestedAtMs) / 1000) * this.speed;
  }

  /** Computes the ride's state at the current moment. */
  private snapshot(record: RideRecord): Ride {
    const base = record.ride;
    const endMs = record.cancelledAtMs ?? this.now();
    const elapsed = this.simElapsed(record, endMs);
    const arrive = SEARCH_SEC + record.pickupSec;
    const board = arrive + WAIT_AT_PICKUP_SEC;
    const done = board + record.tripSec;
    const ride: Ride = {
      ...base,
      driver: base.driver === undefined ? undefined : { ...base.driver },
    };

    const atMs = (simulated: number) =>
      new Date(record.requestedAtMs + (simulated / this.speed) * 1000).toISOString();

    if (elapsed < SEARCH_SEC) {
      ride.status = "searching";
      delete ride.driver;
      delete ride.pickupEtaMinutes;
      delete ride.dropoffEtaMinutes;
    } else if (elapsed < arrive) {
      ride.status = "driver_assigned";
      const progress = (elapsed - SEARCH_SEC) / record.pickupSec;
      if (ride.driver !== undefined) {
        ride.driver.location = roundPoint(
          lerpPoint(record.driverStart, record.quote.origin, progress),
        );
      }
      ride.pickupEtaMinutes = Math.ceil((arrive - elapsed) / 60);
      ride.dropoffEtaMinutes = Math.ceil((done - elapsed) / 60);
    } else if (elapsed < board) {
      ride.status = "driver_arrived";
      if (ride.driver !== undefined) ride.driver.location = roundPoint(record.quote.origin);
      ride.pickupEtaMinutes = 0;
      ride.dropoffEtaMinutes = Math.ceil((done - elapsed) / 60);
    } else if (elapsed < done) {
      ride.status = "on_trip";
      const progress = (elapsed - board) / record.tripSec;
      if (ride.driver !== undefined) {
        ride.driver.location = roundPoint(
          lerpPoint(record.quote.origin, record.quote.destination, progress),
        );
      }
      delete ride.pickupEtaMinutes;
      ride.dropoffEtaMinutes = Math.ceil((done - elapsed) / 60);
    } else {
      ride.status = "completed";
      if (ride.driver !== undefined) {
        ride.driver.location = roundPoint(record.quote.destination);
      }
      delete ride.pickupEtaMinutes;
      delete ride.dropoffEtaMinutes;
      ride.completedAt = atMs(done);
    }

    if (record.cancelledAtMs !== undefined) {
      ride.status = "cancelled";
      ride.cancelledAt = new Date(record.cancelledAtMs).toISOString();
      delete ride.pickupEtaMinutes;
      delete ride.dropoffEtaMinutes;
    }
    return ride;
  }

  private makeDriver(serviceKey: string, location: LatLng): Driver {
    const pick = <T>(items: T[]): T => {
      const item = items[Math.floor(this.random() * items.length)];
      if (item === undefined) throw new Error("Can't pick a mock driver value.");
      return item;
    };
    const digits = (count: number) =>
      Array.from({ length: count }, () => Math.floor(this.random() * 10)).join("");

    const car =
      serviceKey === "TAPSI_MOTO"
        ? pick(BIKES)
        : serviceKey === "PLUS"
          ? pick(PLUS_CARS)
          : pick(CARS);
    const plate =
      serviceKey === "TAPSI_MOTO"
        ? `${digits(3)}-${digits(5)}`
        : `${digits(2)} ${pick(PLATE_LETTERS)} ${digits(3)} - ${digits(2)}`;

    return {
      name: pick(NAMES),
      rating: Math.round((4.5 + this.random() * 0.5) * 100) / 100,
      car,
      color: pick(COLORS),
      plate,
      location: roundPoint(location),
    };
  }
}

function isActive(status: Ride["status"]): boolean {
  return (
    status === "searching" ||
    status === "driver_assigned" ||
    status === "driver_arrived" ||
    status === "on_trip"
  );
}
