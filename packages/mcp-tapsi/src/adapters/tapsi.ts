import { randomUUID } from "node:crypto";
import type { CancelResult, Driver, Point, Quote, Ride, RideStatus } from "../types.js";
import type { TapsiAdapter } from "./adapter.js";
import { TapsiApiError, type TapsiClient } from "../tapsi/client.js";

/**
 * Experimental real Tapsi backend. Endpoints and request bodies are copied
 * from the public app.tapsi.cab bundle (2026-12-13), not from documentation.
 * Route existence was verified without an account (401/403/406, never 404),
 * but the success shapes, booking, status and cancel flows are not live-verified.
 */

const DEFAULT_QUOTE_TTL_MS = 120_000;

interface QuoteSecret {
  previewToken: string;
}

export class RealTapsiAdapter implements TapsiAdapter {
  readonly name = "real" as const;
  private readonly quotes = new Map<string, Quote>();
  private readonly quoteSecrets = new Map<string, QuoteSecret>();
  private lastRideId?: string;

  constructor(private readonly client: TapsiClient) {}

  isLoggedIn(): boolean {
    return this.client.isLoggedIn();
  }

  async getQuotes(origin: Point, destination: Point, services?: string[]): Promise<Quote[]> {
    const body = await this.client.call<unknown>("POST", "/v3.1/ride/preview", {
      origin: { latitude: origin.lat, longitude: origin.lng },
      destinations: [{ latitude: destination.lat, longitude: destination.lng }],
      rider: null,
      needTrunk: false,
      silentMode: false,
      waitingTime: 0,
      gateway: "CAB",
      initiatedVia: "WEB",
      metadata: {
        flowType: "ORIGIN_FIRST",
        previewType: "ORIGIN_FIRST",
      },
    });

    const parsed = parsePreview(body, origin, destination);
    const previewToken = parsed.previewToken;
    if (previewToken === undefined) {
      throw new Error(
        "Tapsi returned ride previews without a preview token, so they can't be booked. Nothing was booked. Try again; if it keeps happening, the web app API has changed.",
      );
    }

    const wanted =
      services === undefined || services.length === 0
        ? parsed.quotes
        : parsed.quotes.filter((quote) => services.includes(quote.serviceKey));
    if (wanted.length === 0) {
      throw new Error(
        `Tapsi returned no bookable services${services?.length ? ` for ${services.join(", ")}` : ""}. Check the coordinates and try again. Nothing was booked.`,
      );
    }

    // ETA is not always in the preview. The web app asks the transparency
    // endpoint for the selected service; do it best-effort for every quote.
    await Promise.all(
      wanted.map(async (quote) => {
        if (quote.etaSource !== "unavailable") return;
        const eta = await this.transparencyEta(previewToken, quote.serviceKey);
        if (eta !== undefined) {
          quote.tripMinutes = eta;
          quote.etaSource = "transparency";
        }
      }),
    );

    for (const quote of wanted) {
      this.quotes.set(quote.quoteId, quote);
      this.quoteSecrets.set(quote.quoteId, { previewToken });
    }
    return wanted;
  }

  async getQuote(quoteId: string): Promise<Quote | undefined> {
    const quote = this.quotes.get(quoteId);
    if (quote === undefined || Date.parse(quote.expiresAt) <= Date.now()) return undefined;
    return quote;
  }

  async requestRide(quoteId: string): Promise<Ride> {
    const quote = await this.getQuote(quoteId);
    const secret = this.quoteSecrets.get(quoteId);
    if (quote === undefined || secret === undefined) {
      throw new Error(
        `Quote ${quoteId} is unknown or expired. Call tapsi_get_quotes for a new quote and ask the user again. Nothing was booked.`,
      );
    }

    // A quote books at most one ride; consume it before the network call so a
    // retry cannot book twice.
    this.quotes.delete(quoteId);
    this.quoteSecrets.delete(quoteId);

    const body = await this.client.call<unknown>(
      "POST",
      `/v3/ride-request/${encodeURIComponent(quote.serviceKey)}/request`,
      {
        origin: { latitude: quote.origin.lat, longitude: quote.origin.lng },
        destinations: [{ latitude: quote.destination.lat, longitude: quote.destination.lng }],
        previewToken: secret.previewToken,
        waitingTime: 0,
        gateway: "CAB",
        serviceOptions: { needTrunk: false, silentMode: false },
      },
      { action: true, actionLabel: "Tapsi ride booking", retry: false },
    );

    const raw =
      isObject(body) && isObject(body.rideRequest)
        ? body.rideRequest
        : isObject(body) && isObject(body.ride)
          ? body.ride
          : body;
    const ride = parseRide(raw, quote);
    if (ride.rideId === "") {
      throw new TapsiApiError(
        "Tapsi accepted the booking request but returned no ride id. The ride may have been created. Do NOT retry automatically: check the Tapsi app or call tapsi_get_ride_status if you have an id.",
        { status: 200, code: "NO_RIDE_ID", mayHaveSucceeded: true },
      );
    }
    this.lastRideId = ride.rideId;
    return ride;
  }

  async getRide(rideId: string): Promise<Ride | undefined> {
    const body = await this.client.call<unknown>("GET", `/v2.3/ride/${encodeURIComponent(rideId)}`);
    const raw = isObject(body) && isObject(body.ride) ? body.ride : body;
    const ride = parseRide(raw);
    if (ride.rideId === "") {
      throw new Error(`Tapsi returned no usable ride for id ${rideId}.`);
    }
    return ride;
  }

  async getActiveRide(): Promise<Ride | undefined> {
    if (this.lastRideId === undefined) return undefined;
    try {
      const ride = await this.getRide(this.lastRideId);
      return ride !== undefined && isActive(ride.status) ? ride : undefined;
    } catch {
      return undefined;
    }
  }

  async cancelRide(rideId: string, reason?: string): Promise<CancelResult> {
    const current = await this.getRide(rideId);
    if (current === undefined) throw new Error(`No Tapsi ride with id ${rideId}.`);
    if (!isActive(current.status)) {
      throw new Error(`Ride ${rideId} is ${current.status} and can't be cancelled.`);
    }
    if (current.status === "on_trip") {
      throw new Error("You're already on the trip; ask the driver to stop instead of cancelling.");
    }

    // The app's assigned-ride cancel sends a reason object from Tapsi's own
    // picker, not free text. Match it best-effort; if the picker fails, send no
    // reason rather than a shape Tapsi may reject.
    const cancellationReason =
      reason === undefined ? undefined : await this.pickCancellationReason(rideId, reason);

    const response =
      current.status === "searching"
        ? await this.client.call<unknown>(
            "DELETE",
            `/v2.1/ride/request/${encodeURIComponent(rideId)}`,
            undefined,
            { action: true, actionLabel: "Tapsi ride cancellation", retry: false },
          )
        : await this.client.call<unknown>(
            "DELETE",
            `/v2/ride/${encodeURIComponent(rideId)}`,
            cancellationReason === undefined ? {} : { cancellationReason },
            { action: true, actionLabel: "Tapsi ride cancellation", retry: false },
          );

    const after = await this.getRide(rideId).catch(() => undefined);
    const ride: Ride = {
      ...(after ?? current),
      status: "cancelled",
      cancelledAt: new Date().toISOString(),
      ...(reason !== undefined && { cancellationReason: reason }),
    };
    let detail: unknown;
    if (findFee(response) === null && findFee(after) === null) {
      detail = await this.client
        .call<unknown>("GET", `/v2.3/ride/history/${encodeURIComponent(rideId)}`)
        .catch(() => undefined);
    }
    const fee = findFee(response) ?? findFee(after) ?? findFee(detail) ?? null;
    if (fee !== null) ride.cancellationFeeToman = fee;
    return { ride, feeToman: fee, feeReported: fee !== null };
  }

  async listRides(limit: number): Promise<Ride[]> {
    const body = await this.client.call<unknown>(
      "GET",
      `/v2.3/ride/history?limit=${limit}&page=1&gateway=CAB&statuses=FINISHED,CANCELED`,
    );
    const rides = ridesFromHistory(body);
    if (rides === undefined) {
      throw new Error(
        "Tapsi returned an unexpected ride-history response, so history can't be verified right now. Nothing was invented.",
      );
    }
    return rides
      .map((raw) => parseRide(raw))
      .filter((ride) => ride.rideId !== "")
      .sort((a, b) => Date.parse(b.requestedAt) - Date.parse(a.requestedAt))
      .slice(0, limit);
  }

  /** Best-effort match of the user's note to one of Tapsi's own cancel reasons. */
  private async pickCancellationReason(
    rideId: string,
    note: string,
  ): Promise<Record<string, unknown> | undefined> {
    try {
      const body = await this.client.call<unknown>(
        "GET",
        `/v3/active-ride/${encodeURIComponent(rideId)}/cancelReasons`,
      );
      if (!isObject(body)) return undefined;
      const data = isObject(body.data) ? body.data : undefined;
      const reasons = Array.isArray(body.reasons)
        ? body.reasons
        : Array.isArray(data?.reasons)
          ? data.reasons
          : [];
      const needle = note.trim().toLowerCase();
      if (needle === "") return undefined;
      return reasons
        .filter(isObject)
        .find((item) =>
          [str(item.title), str(item.description), str(item.name), str(item.code)].some(
            (value) => value !== undefined && value.toLowerCase().includes(needle),
          ),
        );
    } catch {
      return undefined;
    }
  }

  private async transparencyEta(
    previewToken: string,
    serviceKey: string,
  ): Promise<number | undefined> {
    try {
      const body = await this.client.call<unknown>(
        "GET",
        `/v3/ride/preview/transparency/${encodeURIComponent(serviceKey)}?previewToken=${encodeURIComponent(previewToken)}`,
      );
      if (!isObject(body)) return undefined;
      return firstNumber(body.etaMinutes, body.tripMinutes, body.durationMinutes);
    } catch {
      return undefined;
    }
  }
}

interface PreviewResult {
  quotes: Quote[];
  previewToken?: string;
}

/**
 * Reads the v3.1 preview response:
 * { token, ttl, origin, destinations, tabs: [{ key, items: [{ service }] }] }
 * Each service has prices[defaultPriceStep].passengerShare in Toman (IRT).
 */
export function parsePreview(
  body: unknown,
  origin: Point,
  destination: Point,
  now = Date.now(),
): PreviewResult {
  const root = isObject(body) ? body : {};
  const previewToken = str(root.token) ?? str(root.previewToken);
  const ttlSeconds = firstNumber(root.ttl, root.ttlSeconds, root.expiresIn);
  const ttlMs =
    ttlSeconds !== undefined && ttlSeconds > 0 ? ttlSeconds * 1000 : DEFAULT_QUOTE_TTL_MS;
  const expiresAt = new Date(now + ttlMs).toISOString();

  const resolvedOrigin = withLabel(origin, labelFrom(root.origin));
  const destinationList = Array.isArray(root.destinations) ? root.destinations : [];
  const resolvedDestination = withLabel(destination, labelFrom(destinationList[0]));

  const services = servicesFromPreview(root);
  const quotes: Quote[] = [];
  for (const service of services) {
    const serviceKey = str(service.key) ?? str(service.serviceKey);
    if (serviceKey === undefined) continue;
    if (service.isAvailable === false) continue;

    const prices = Array.isArray(service.prices) ? service.prices.filter(isObject) : [];
    const defaultStep = firstNumber(service.defaultPriceStep, service.priceStep) ?? 0;
    const price = prices[defaultStep] ?? prices[0];
    if (price === undefined) continue;
    const passengerShare = firstNumber(price.passengerShare, price.price, price.fare);
    if (passengerShare === undefined || passengerShare <= 0) continue;

    const discount = firstNumber(price.discount) ?? 0;
    const pickupEta = firstNumber(service.pickupEtaMinutes, service.pickupEta);
    const tripMinutes = firstNumber(service.tripMinutes, service.durationMinutes, service.duration);
    const serviceName =
      str(service.title) ?? str(service.name) ?? str(service.subtitle) ?? serviceKey;

    quotes.push({
      quoteId: `q_${randomUUID().slice(0, 8)}`,
      serviceKey,
      serviceName,
      origin: resolvedOrigin,
      destination: resolvedDestination,
      priceToman: Math.round(passengerShare),
      discountToman: Math.max(0, Math.round(discount)),
      pickupEtaMinutes: pickupEta === undefined ? null : Math.max(0, Math.round(pickupEta)),
      tripMinutes: tripMinutes === undefined ? null : Math.max(0, Math.round(tripMinutes)),
      etaSource: pickupEta !== undefined || tripMinutes !== undefined ? "service" : "unavailable",
      expiresAt,
    });
  }

  return {
    quotes,
    ...(previewToken !== undefined && { previewToken }),
  };
}

interface ServiceLike extends Record<string, unknown> {
  key?: unknown;
  serviceKey?: unknown;
  title?: unknown;
  name?: unknown;
  subtitle?: unknown;
  isAvailable?: unknown;
  defaultPriceStep?: unknown;
  priceStep?: unknown;
  prices?: unknown;
  pickupEtaMinutes?: unknown;
  pickupEta?: unknown;
  etaMinutes?: unknown;
  eta?: unknown;
  tripMinutes?: unknown;
  durationMinutes?: unknown;
  duration?: unknown;
}

function servicesFromPreview(root: Record<string, unknown>): ServiceLike[] {
  const result: ServiceLike[] = [];
  const tabs = Array.isArray(root.tabs) ? root.tabs : [];
  // The app uses the CAR tab for normal rides; keep DELIVERY/INTER_CITY out.
  const carTab = tabs.find((tab) => isObject(tab) && tab.key === "CAR");
  const selectedTabs = carTab === undefined ? tabs : [carTab];
  for (const tab of selectedTabs) {
    if (!isObject(tab)) continue;
    const items = Array.isArray(tab.items) ? tab.items : [];
    for (const item of items) {
      if (!isObject(item)) continue;
      if (isObject(item.service)) {
        result.push(item.service as ServiceLike);
      } else if (str(item.key) !== undefined) {
        result.push(item as ServiceLike);
      }
    }
  }
  if (result.length === 0) {
    const services = Array.isArray(root.services) ? root.services : [];
    for (const service of services) {
      if (isObject(service)) result.push(service as ServiceLike);
    }
  }
  return result;
}

export function parseRide(raw: unknown, fallback?: Quote): Ride {
  const ride = isObject(raw) ? raw : {};
  const quote = fallback;
  const origin = pointFrom(ride.origin) ?? quote?.origin ?? { lat: NaN, lng: NaN, label: "origin" };
  const destination = pointFrom(firstOf(ride.destinations)) ??
    pointFrom(ride.destination) ??
    quote?.destination ?? { lat: NaN, lng: NaN, label: "destination" };

  const serviceKey = str(ride.serviceKey) ?? str(ride.service) ?? quote?.serviceKey ?? "";
  const status = mapStatus(
    str(ride.status) ?? str(ride.assumedStatus) ?? str(ride.latest_ride_status),
  );
  const priceToman =
    firstNumber(ride.passengerShare, ride.fare, ride.price) ?? quote?.priceToman ?? 0;
  const createdAt = isoFrom(ride.createdAt) ?? new Date().toISOString();
  const driver = driverFrom(ride.driver) ?? driverFrom(ride.driverInfo);

  const pickupEtaMinutes = etaMinutesFrom(
    firstNumber(ride.driverArrivalEstimation),
    ride.arrivedAt,
  );
  const dropoffEtaMinutes = etaMinutesFrom(undefined, ride.arrivalTime);
  const cancellationFee = findFee(ride);

  return {
    rideId: str(ride.id) ?? str(ride.rideId) ?? "",
    status,
    serviceKey,
    ...(quote?.serviceName !== undefined && { serviceName: quote.serviceName }),
    origin,
    destination,
    priceToman: Math.round(priceToman),
    requestedAt: createdAt,
    ...(driver !== undefined && { driver }),
    ...(pickupEtaMinutes !== undefined && { pickupEtaMinutes }),
    ...(dropoffEtaMinutes !== undefined && { dropoffEtaMinutes }),
    ...(str(statusTitle(ride)) !== undefined && { statusText: statusTitle(ride) }),
    ...(cancellationFee !== null && { cancellationFeeToman: cancellationFee }),
    ...(str(ride.cancellationReason) !== undefined && {
      cancellationReason: str(ride.cancellationReason),
    }),
    ...(status === "completed" &&
      isoFrom(ride.updatedAt) !== undefined && {
        completedAt: isoFrom(ride.updatedAt),
      }),
    ...(status === "cancelled" &&
      isoFrom(ride.updatedAt) !== undefined && {
        cancelledAt: isoFrom(ride.updatedAt),
      }),
  };
}

function driverFrom(raw: unknown): Driver | undefined {
  if (!isObject(raw)) return undefined;
  const profile = isObject(raw.profile) ? raw.profile : raw;
  const vehicle = isObject(raw.vehicle) ? raw.vehicle : {};
  const firstName = str(profile.firstName) ?? "";
  const lastName = str(profile.lastName) ?? "";
  const name = `${firstName} ${lastName}`.trim() || str(raw.name) || "Driver";
  const color = str(vehicle.color) ?? str(raw.vehicleColor) ?? "";
  const model = str(vehicle.model) ?? str(raw.vehicleModel) ?? "";
  const car = `${color} ${model}`.trim() || str(raw.car) || "";
  const plate = formatPlate(vehicle.plateNumber) ?? str(raw.plate) ?? "";
  const location = pointFrom(raw.location) ?? pointFrom(raw.driverLocation);

  return {
    name,
    rating: firstNumber(profile.rate, profile.rating, raw.rate, raw.rating) ?? null,
    car,
    color,
    plate,
    ...(location !== undefined && { location: { lat: location.lat, lng: location.lng } }),
  };
}

export function formatPlate(raw: unknown): string | undefined {
  if (!isObject(raw)) return undefined;
  const payload = isObject(raw.payload) ? raw.payload : raw;
  const direct = str(payload.plateNumber);
  if (direct !== undefined) return direct;
  const first = str(payload.firstPart);
  const second = str(payload.secondPart);
  const letter = str(payload.letter) ?? "";
  const province = str(payload.provinceCode) ?? str(payload.province);
  if (first === undefined || second === undefined) return undefined;
  const left = `${first} ${letter} ${second}`.replace(/\s+/g, " ").trim();
  return province === undefined ? left : `${left} - ایران ${province}`;
}

function mapStatus(raw: string | undefined): RideStatus {
  switch (raw) {
    case "FINDING_DRIVER":
    case "WAITING_FOR_DRIVER":
      return "searching";
    case "DRIVER_ASSIGNED":
    case "ASSIGNED":
    case "DRIVER_ARRIVING":
      return "driver_assigned";
    case "DRIVER_ARRIVED":
      return "driver_arrived";
    case "ON_BOARD":
    case "ON_ROUTE":
    case "IN_RIDE":
      return "on_trip";
    case "FINISHED":
    case "COMPLETED":
    case "TRIP_ENDED":
      return "completed";
    case "CANCELED":
    case "CANCELLED":
      return "cancelled";
    case "DRIVER_NOT_FOUND":
      return "no_driver_found";
    default:
      return "searching";
  }
}

function isActive(status: RideStatus): boolean {
  return (
    status === "searching" ||
    status === "driver_assigned" ||
    status === "driver_arrived" ||
    status === "on_trip"
  );
}

function pointFrom(raw: unknown): Point | undefined {
  if (!isObject(raw)) return undefined;
  const location = isObject(raw.location) ? raw.location : raw;
  const lat = firstNumber(location.latitude, location.lat);
  const lng = firstNumber(location.longitude, location.lng);
  if (lat === undefined || lng === undefined) return undefined;
  const label =
    str(raw.shortAddress) ??
    str(raw.address) ??
    str(raw.formatted_address) ??
    str(raw.label) ??
    `${lat},${lng}`;
  return { lat, lng, label };
}

function labelFrom(raw: unknown): string | undefined {
  if (!isObject(raw)) return undefined;
  return str(raw.shortAddress) ?? str(raw.address) ?? str(raw.formatted_address) ?? str(raw.label);
}

function withLabel(point: Point, label: string | undefined): Point {
  return label === undefined ? point : { ...point, label };
}

function statusTitle(ride: Record<string, unknown>): string | undefined {
  const details = isObject(ride.statusDetails) ? ride.statusDetails : undefined;
  const info = isObject(ride.statusInfo) ? ride.statusInfo : undefined;
  return str(details?.title) ?? str(details?.description) ?? str(info?.text);
}

function etaMinutesFrom(
  explicitMinutes: number | undefined,
  timestamp: unknown,
): number | undefined {
  if (explicitMinutes !== undefined) return Math.max(0, Math.ceil(explicitMinutes));
  const target = isoFrom(timestamp);
  if (target === undefined) return undefined;
  const milliseconds = Date.parse(target) - Date.now();
  if (!Number.isFinite(milliseconds)) return undefined;
  return Math.max(0, Math.ceil(milliseconds / 60_000));
}

function findFee(raw: unknown): number | null {
  if (!isObject(raw)) return null;
  const direct = firstNumber(
    raw.cancellationFeeToman,
    raw.cancellationPenalty,
    raw.cancellationFee,
    raw.penalty,
  );
  if (direct !== undefined) return Math.round(direct);
  for (const key of ["data", "ride", "rideRequest", "rideDetails"]) {
    const nested = raw[key];
    if (isObject(nested)) {
      const fee = findFee(nested);
      if (fee !== null) return fee;
    }
  }
  return null;
}

function ridesFromHistory(body: unknown): unknown[] | undefined {
  if (Array.isArray(body)) return body;
  if (!isObject(body)) return undefined;
  if (Array.isArray(body.rides)) return body.rides;
  if (isObject(body.data) && Array.isArray(body.data.rides)) return body.data.rides;
  return undefined;
}

function firstOf(value: unknown): unknown {
  return Array.isArray(value) ? value[0] : undefined;
}

function firstNumber(...values: unknown[]): number | undefined {
  for (const value of values) {
    const number = num(value);
    if (number !== undefined) return number;
  }
  return undefined;
}

function isoFrom(value: unknown): string | undefined {
  const number = num(value);
  if (number !== undefined) {
    const milliseconds = number > 1e12 ? number : number > 1e9 ? number * 1000 : number;
    const date = new Date(milliseconds);
    if (Number.isFinite(date.getTime())) return date.toISOString();
  }
  const text = str(value);
  if (text !== undefined) {
    const date = new Date(text);
    if (Number.isFinite(date.getTime())) return date.toISOString();
  }
  return undefined;
}

function num(value: unknown): number | undefined {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim() !== "") {
    const parsed = Number(value.replace(/,/g, ""));
    if (Number.isFinite(parsed)) return parsed;
  }
  return undefined;
}

function str(value: unknown): string | undefined {
  if (typeof value === "string" && value.trim() !== "") return value;
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  return undefined;
}

function isObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}
