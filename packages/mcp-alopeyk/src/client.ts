/**
 * HTTP client for the official Alopeyk On-Demand API (v2).
 *
 * Verified against https://docs.alopeyk.com and the official SDKs:
 * - https://github.com/AloPeyk/AloPeyk-Api-PHP
 * - https://github.com/AloPeyk/AloPeyk-Api-Laravel
 *
 * Production base: https://api.alopeyk.com/api/v2
 * Sandbox base:   https://sandbox-api.alopeyk.com/api/v2
 *
 * Every request carries a pre-issued JWT in `Authorization: Bearer ...` and
 * `X-Requested-With: XMLHttpRequest`. The token comes from ALOPEYK_TOKEN at
 * call time and is never logged or returned.
 */

import { maskPhone, maskPhonesInText } from "./geo.js";
import type {
  AccountInfo,
  CancelReceipt,
  CourierInfo,
  EtaInfo,
  OrderReceipt,
  OrderStatus,
} from "./types.js";

const PRODUCTION_BASE = "https://api.alopeyk.com/api/v2";
const SANDBOX_BASE = "https://sandbox-api.alopeyk.com/api/v2";
const REQUEST_TIMEOUT_MS = 15_000;
const MAX_ATTEMPTS = 3;
const LOCATION_CACHE_TTL_MS = 60_000;
const LOCATION_CACHE_MAX_ENTRIES = 50;
const USER_AGENT = "diyar-mcp/alopeyk (+https://github.com/Kia-Karami/Diyar)";

export const SOURCE = "alopeyk-api";
export const SETUP_URL = "https://alopeyk.com/contact?unit=sales";
export const DOCS_URL = "https://docs.alopeyk.com/alopeyk/authentication";

const STATUS_LABELS: Record<string, string> = {
  new: "Order created; ready to be offered to a courier",
  searching: "Looking for a courier",
  cancelled: "Cancelled",
  expired: "Expired; no courier accepted the order",
  accepted: "Courier accepted the order",
  picking: "Courier arrived at the origin",
  delivering: "Courier is delivering the parcel",
  delivered: "Parcel delivered",
  finished: "Order finished",
  scheduled: "Scheduled for later",
};

const ORDER_STATUS_COLUMNS =
  "*,addresses,screenshot,progress,courier_info,next_address_any,customer,last_position_minimal,eta_minimal";

export interface ApiResult<T> {
  data: T;
  retrieved_at: string;
}

export interface PriceData {
  price_toman: number;
  price_before_discount_toman: number | null;
  discount_toman: number | null;
  price_with_return_toman: number | null;
  duration_seconds: number | null;
  distance_meters: number | null;
}

export interface LocationSuggestion {
  title: string;
  region: string | null;
  city: string | null;
  lat: number;
  lng: number;
}

export interface OrderRequest {
  transportType: string;
  origin: { lat: number; lng: number };
  destination: { lat: number; lng: number };
}

export type ErrorKind = "auth" | "network" | "http" | "malformed" | "api" | "validation";

export class AlopeykError extends Error {
  readonly kind: ErrorKind;
  readonly status: number | undefined;

  constructor(message: string, kind: ErrorKind, status?: number) {
    super(message);
    this.name = "AlopeykError";
    this.kind = kind;
    this.status = status;
  }
}

interface CacheEntry {
  expiresAt: number;
  token: string;
  value: unknown;
  retrievedAt: string;
}

const locationCache = new Map<string, CacheEntry>();

/** Test helper; the cache is otherwise managed automatically. */
export function clearCache(): void {
  locationCache.clear();
}

export function getApiBase(env: Record<string, string | undefined> = process.env): string {
  return env.ALOPEYK_ENVIRONMENT?.trim().toLowerCase() === "sandbox"
    ? SANDBOX_BASE
    : PRODUCTION_BASE;
}

export function getToken(
  env: Record<string, string | undefined> = process.env,
): string | undefined {
  const token = env.ALOPEYK_TOKEN?.trim();
  return token !== undefined && token.length > 0 ? token : undefined;
}

export function requireToken(env: Record<string, string | undefined> = process.env): string {
  const token = getToken(env);
  if (token === undefined) {
    throw new AlopeykError(
      `ALOPEYK_TOKEN is not set. Request an Alopeyk API access token from ${SETUP_URL} (documentation: ${DOCS_URL}), set ALOPEYK_TOKEN in the MCP server environment, and restart the server.`,
      "auth",
    );
  }
  return token;
}

/** Remove the token and phone numbers from any text that leaves this module. */
export function redactSecrets(text: string, token?: string): string {
  const secret = token?.trim() || getToken();
  let redacted = text;
  if (secret !== undefined && secret.length >= 4) {
    redacted = redacted.split(secret).join("[REDACTED]");
  }
  redacted = redacted.replace(/Bearer\s+[A-Za-z0-9._~+/=-]+/gi, "Bearer [REDACTED]");
  redacted = redacted.replace(
    /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\b/g,
    "[REDACTED]",
  );
  return maskPhonesInText(redacted);
}

export async function fetchPrice(input: OrderRequest): Promise<ApiResult<PriceData>> {
  const envelope = await request("orders/price/calc", {
    method: "POST",
    body: {
      transport_type: input.transportType,
      addresses: [
        {
          type: "origin",
          lat: String(input.origin.lat),
          lng: String(input.origin.lng),
        },
        {
          type: "destination",
          lat: String(input.destination.lat),
          lng: String(input.destination.lng),
        },
      ],
      has_return: false,
      cashed: false,
    },
    retry: true,
    action: "Price calculation",
  });

  if (!isRecord(envelope.object)) {
    throw malformed("Price calculation");
  }
  return {
    data: parsePriceObject(envelope.object),
    retrieved_at: envelope.retrieved_at,
  };
}

export async function searchPlaces(input: string): Promise<ApiResult<LocationSuggestion[]>> {
  const query = new URLSearchParams({ input: input.trim() });
  const envelope = await request(`locations?${query.toString()}`, {
    method: "GET",
    retry: true,
    action: "Location search",
    cacheKey: `locations:${input.trim()}`,
  });

  if (!Array.isArray(envelope.object)) {
    throw new AlopeykError(
      "Alopeyk returned an unexpected location search response. Try a more specific address or pass 'lat,lng'.",
      "malformed",
    );
  }

  const suggestions: LocationSuggestion[] = [];
  for (const entry of envelope.object) {
    if (!isRecord(entry)) {
      continue;
    }
    const lat = asNumber(entry.lat);
    const lng = asNumber(entry.lng);
    const title = asString(entry.title);
    if (lat === undefined || lng === undefined || title === undefined) {
      continue;
    }
    suggestions.push({
      title,
      region: asString(entry.region) ?? null,
      city: asString(entry.city) ?? asString(entry.city_fa) ?? null,
      lat,
      lng,
    });
  }

  if (suggestions.length === 0) {
    throw new AlopeykError(
      "No Alopeyk location matched that address. Pass coordinates as 'lat,lng', or use a more specific landmark or street name.",
      "validation",
    );
  }

  return { data: suggestions, retrieved_at: envelope.retrieved_at };
}

/** Place one order. Never retried: the order may already exist. */
export async function createOrder(input: OrderRequest): Promise<ApiResult<OrderReceipt>> {
  const envelope = await request("orders", {
    method: "POST",
    body: {
      transport_type: input.transportType,
      addresses: [
        {
          type: "origin",
          lat: String(input.origin.lat),
          lng: String(input.origin.lng),
        },
        {
          type: "destination",
          lat: String(input.destination.lat),
          lng: String(input.destination.lng),
        },
      ],
      has_return: false,
      cashed: false,
    },
    retry: false,
    action: "Place order",
  });

  if (!isRecord(envelope.object)) {
    throw uncertainResponseError("Place order");
  }

  try {
    const receipt = parseOrderObject(envelope.object);
    return { data: receipt, retrieved_at: envelope.retrieved_at };
  } catch (error) {
    if (error instanceof AlopeykError) {
      throw uncertainResponseError("Place order");
    }
    throw error;
  }
}

export async function fetchOrder(orderId: string): Promise<ApiResult<OrderStatus>> {
  const query = new URLSearchParams({ columns: ORDER_STATUS_COLUMNS });
  const envelope = await request(`orders/${encodeURIComponent(orderId)}?${query.toString()}`, {
    method: "GET",
    retry: true,
    action: "Order status",
  });

  if (!isRecord(envelope.object)) {
    throw malformed("Order status");
  }

  const status = parseStatusObject(envelope.object);
  return { data: status, retrieved_at: envelope.retrieved_at };
}

/** Cancel one order. Never retried: cancellation is not an idempotent action here. */
export async function cancelOrder(orderId: string): Promise<ApiResult<CancelReceipt>> {
  const query = new URLSearchParams({ comment: "Cancelled by the user via Diyar MCP" });
  const envelope = await request(
    `orders/${encodeURIComponent(orderId)}/cancel?${query.toString()}`,
    {
      method: "GET",
      retry: false,
      action: "Cancel order",
    },
  );

  if (!isRecord(envelope.object)) {
    throw uncertainResponseError("Cancel order");
  }

  const cancelStatus = asString(envelope.object.status);
  if (cancelStatus === undefined) {
    throw uncertainResponseError("Cancel order");
  }

  const fee = firstNumber(envelope.object, ["cancellation_fee", "cancel_fee", "penalty", "fee"]);

  return {
    data: {
      order_id: asId(envelope.object.id) ?? orderId,
      status: cancelStatus,
      fee_toman: fee ?? null,
      fee_source: fee === undefined ? "none_reported" : "api",
      source: SOURCE,
      retrieved_at: envelope.retrieved_at,
    },
    retrieved_at: envelope.retrieved_at,
  };
}

export async function fetchProfile(): Promise<ApiResult<AccountInfo>> {
  const envelope = await request("show-profile?columns=*,credit", {
    method: "GET",
    retry: true,
    action: "Account check",
  });

  const root = envelope.object;
  const record = isRecord(root) && isRecord(root.user) ? root.user : root;
  if (!isRecord(record)) {
    throw malformed("Account check");
  }

  const first = asString(record.firstname);
  const last = asString(record.lastname);
  const name = [first, last]
    .filter((part) => part !== undefined)
    .join(" ")
    .trim();
  const rawPhone = asString(record.phone);
  const credit = firstNumber(record, ["credit", "user_credit"]);

  return {
    data: {
      id: asId(record.id) ?? null,
      name: name.length > 0 ? name : null,
      phone_masked: maskPhone(rawPhone),
      credit_toman: credit ?? null,
    },
    retrieved_at: envelope.retrieved_at,
  };
}

interface RequestOptions {
  method: "GET" | "POST";
  body?: unknown;
  retry: boolean;
  action: string;
  cacheKey?: string;
}

interface Envelope {
  object: unknown;
  message: string | null;
  retrieved_at: string;
}

async function request(path: string, options: RequestOptions): Promise<Envelope> {
  const token = requireToken();
  const url = `${getApiBase()}/${path}`;

  if (options.cacheKey !== undefined) {
    const cached = locationCache.get(options.cacheKey);
    if (cached !== undefined) {
      if (cached.expiresAt > Date.now() && cached.token === token) {
        return {
          object: cached.value,
          message: null,
          retrieved_at: cached.retrievedAt,
        };
      }
      locationCache.delete(options.cacheKey);
    }
  }

  const headers: Record<string, string> = {
    Accept: "application/json",
    Authorization: `Bearer ${token}`,
    "X-Requested-With": "XMLHttpRequest",
    "User-Agent": USER_AGENT,
  };
  if (options.method === "POST") {
    headers["Content-Type"] = "application/json; charset=utf-8";
  }

  const attempts = options.retry ? MAX_ATTEMPTS : 1;
  let response: Response | undefined;
  let lastNetworkError: unknown;

  for (let attempt = 0; attempt < attempts; attempt += 1) {
    try {
      response = await fetch(url, {
        method: options.method,
        headers,
        body: options.method === "POST" ? JSON.stringify(options.body ?? {}) : undefined,
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
      lastNetworkError = undefined;
    } catch (error) {
      lastNetworkError = error;
      if (attempt < attempts - 1) {
        await sleep(backoff(attempt));
        continue;
      }
      throw networkError(options.action, options.retry, error);
    }

    const retryable = response.status === 429 || response.status >= 500;
    if (retryable && attempt < attempts - 1) {
      // Drain the body so the connection can be reused.
      await response.text().catch(() => undefined);
      await sleep(backoff(attempt));
      continue;
    }

    break;
  }

  if (response === undefined) {
    throw networkError(options.action, options.retry, lastNetworkError);
  }

  const httpStatus = response.status;
  let raw = "";
  try {
    raw = await response.text();
  } catch {
    if (!options.retry) {
      throw uncertainResponseError(options.action, httpStatus);
    }
    throw new AlopeykError(
      `Alopeyk returned HTTP ${httpStatus} but the response could not be read. Try again later.`,
      "http",
      httpStatus,
    );
  }

  if (httpStatus === 401 || httpStatus === 403) {
    throw authError(httpStatus, options.action);
  }

  let parsed: unknown;
  try {
    parsed = raw.length > 0 ? JSON.parse(raw) : {};
  } catch {
    if (!options.retry && httpStatus >= 200 && httpStatus < 300) {
      throw uncertainResponseError(options.action, httpStatus);
    }
    if (httpStatus >= 500 && !options.retry) {
      throw uncertainServerError(options.action, httpStatus);
    }
    throw new AlopeykError(
      `Alopeyk returned a non-JSON response (HTTP ${httpStatus}) while handling: ${options.action}. The service may be unavailable; try again later.`,
      "malformed",
      httpStatus,
    );
  }

  if (!isRecord(parsed)) {
    if (!options.retry && httpStatus >= 200 && httpStatus < 300) {
      throw uncertainResponseError(options.action, httpStatus);
    }
    throw new AlopeykError(
      `Alopeyk returned an unexpected response (HTTP ${httpStatus}) while handling: ${options.action}. Try again later.`,
      "malformed",
      httpStatus,
    );
  }

  const apiStatus = asString(parsed.status);
  const apiMessage = extractApiMessage(parsed);

  if (httpStatus >= 500 && !options.retry) {
    throw uncertainServerError(options.action, httpStatus, apiMessage);
  }

  if (httpStatus >= 500) {
    throw httpError(httpStatus, options.action, apiMessage);
  }

  if (apiStatus === "fail") {
    if (httpStatus === 404) {
      throw notFoundError(options.action, apiMessage);
    }
    throw new AlopeykError(
      `Alopeyk rejected the request while handling: ${options.action}${detailSuffix(apiMessage)}`,
      "api",
      httpStatus >= 400 ? httpStatus : undefined,
    );
  }

  if (httpStatus >= 400) {
    throw httpError(httpStatus, options.action, apiMessage);
  }

  if (apiStatus !== undefined && apiStatus !== "success") {
    if (!options.retry && httpStatus >= 200 && httpStatus < 300) {
      throw uncertainResponseError(options.action, httpStatus);
    }
    throw new AlopeykError(
      `Alopeyk returned an unexpected status while handling: ${options.action}. Try again later.`,
      "malformed",
      httpStatus,
    );
  }

  const object = parsed.object ?? parsed.data;
  if (object === undefined) {
    if (!options.retry && httpStatus >= 200 && httpStatus < 300) {
      throw uncertainResponseError(options.action, httpStatus);
    }
    throw new AlopeykError(
      `Alopeyk returned an unexpected response (missing object) while handling: ${options.action}. Try again later.`,
      "malformed",
      httpStatus,
    );
  }

  const retrievedAt = new Date().toISOString();
  if (options.cacheKey !== undefined) {
    locationCache.set(options.cacheKey, {
      expiresAt: Date.now() + LOCATION_CACHE_TTL_MS,
      token,
      value: object,
      retrievedAt,
    });
    if (locationCache.size > LOCATION_CACHE_MAX_ENTRIES) {
      const oldestKey = locationCache.keys().next().value;
      if (oldestKey !== undefined) {
        locationCache.delete(oldestKey);
      }
    }
  }

  return { object, message: apiMessage ?? null, retrieved_at: retrievedAt };
}

function parsePriceObject(object: Record<string, unknown>): PriceData {
  const price = asNumber(object.price);
  const finalPrice = asNumber(object.final_price);
  const priceToman = finalPrice !== undefined && finalPrice > 0 ? finalPrice : price;
  if (priceToman === undefined) {
    throw malformed("Price calculation");
  }

  const discount = asNumber(object.discount);
  return {
    price_toman: Math.round(priceToman),
    price_before_discount_toman: price !== undefined ? Math.round(price) : null,
    discount_toman: discount !== undefined ? Math.round(discount) : null,
    price_with_return_toman: asNumber(object.price_with_return) ?? null,
    duration_seconds: asNumber(object.duration) ?? null,
    distance_meters: asNumber(object.distance) ?? null,
  };
}

function parseOrderObject(object: Record<string, unknown>): OrderReceipt {
  const orderId = asId(object.id);
  if (orderId === undefined) {
    throw malformed("Place order");
  }

  const price = asNumber(object.price);
  const finalPrice = asNumber(object.final_price);
  const priceToman = finalPrice !== undefined && finalPrice > 0 ? finalPrice : price;

  return {
    order_id: orderId,
    status: asString(object.status) ?? "unknown",
    price_toman: priceToman !== undefined ? Math.round(priceToman) : null,
    price_before_discount_toman: price !== undefined ? Math.round(price) : null,
    invoice_number: asString(object.invoice_number) ?? null,
    duration_seconds: asNumber(object.duration) ?? null,
    distance_meters: asNumber(object.distance) ?? null,
    created_at: asString(object.created_at) ?? null,
    source: SOURCE,
    retrieved_at: new Date().toISOString(),
    notes: [],
  };
}

function parseStatusObject(object: Record<string, unknown>): OrderStatus {
  const orderId = asId(object.id);
  if (orderId === undefined) {
    throw malformed("Order status");
  }

  const price = asNumber(object.price);
  const finalPrice = asNumber(object.final_price);
  const priceToman = finalPrice !== undefined && finalPrice > 0 ? finalPrice : price;

  const timestamps: Record<string, string | null> = {};
  for (const key of [
    "created_at",
    "launched_at",
    "accepted_at",
    "picking_at",
    "delivering_at",
    "delivered_at",
    "finished_at",
    "stopped_at",
    "scheduled_at",
    "updated_at",
  ]) {
    timestamps[key] = asString(object[key]) ?? null;
  }

  return {
    order_id: orderId,
    status: asString(object.status) ?? "unknown",
    progress: asNumber(object.progress) ?? null,
    price_toman: priceToman !== undefined ? Math.round(priceToman) : null,
    distance_meters: asNumber(object.distance) ?? null,
    duration_seconds: asNumber(object.duration) ?? null,
    courier: parseCourier(object),
    eta: parseEta(object),
    timestamps,
    next_address: parseNextAddress(object),
    source: SOURCE,
    retrieved_at: new Date().toISOString(),
  };
}

function parseCourier(object: Record<string, unknown>): CourierInfo | null {
  const record = isRecord(object.courier_info)
    ? object.courier_info
    : isRecord(object.courier)
      ? object.courier
      : undefined;
  if (record === undefined) {
    return null;
  }

  const first = asString(record.firstname);
  const last = asString(record.lastname);
  const name = [first, last]
    .filter((part) => part !== undefined)
    .join(" ")
    .trim();
  const vehicleRecord = isRecord(object.courier_vehicle)
    ? object.courier_vehicle
    : isRecord(object.courierVehicle)
      ? object.courierVehicle
      : undefined;
  const vehicle =
    vehicleRecord !== undefined
      ? (asString(vehicleRecord.title) ??
        asString(vehicleRecord.name) ??
        asString(vehicleRecord.label) ??
        null)
      : null;

  return {
    name: name.length > 0 ? name : null,
    phone_masked: maskPhone(asString(record.phone)),
    plate_number: asString(record.plate_number) ?? null,
    rating: asString(record.rates_avg) ?? null,
    vehicle,
  };
}

function parseEta(object: Record<string, unknown>): EtaInfo | null {
  const record = isRecord(object.eta_minimal) ? object.eta_minimal : undefined;
  if (record === undefined) {
    return null;
  }
  const seconds = asNumber(record.duration);
  return {
    seconds: seconds ?? null,
    minutes: seconds !== undefined ? Math.ceil(seconds / 60) : null,
    action: asString(record.action) ?? null,
    distance_meters: asNumber(record.distance) ?? null,
    updated_at: asString(record.updated_at) ?? null,
  };
}

function parseNextAddress(
  object: Record<string, unknown>,
): { type: string | null; status: string | null } | null {
  if (isRecord(object.next_address_any)) {
    return {
      type: asString(object.next_address_any.type) ?? null,
      status: asString(object.next_address_any.status) ?? null,
    };
  }
  if (Array.isArray(object.addresses)) {
    for (const entry of object.addresses) {
      if (!isRecord(entry)) {
        continue;
      }
      const status = asString(entry.status);
      if (status === "pending" || status === "arrived") {
        return { type: asString(entry.type) ?? null, status: status ?? null };
      }
    }
  }
  return null;
}

export function statusLabel(status: string): string {
  return STATUS_LABELS[status.toLowerCase()] ?? "Unknown Alopeyk status";
}

function malformed(action: string): AlopeykError {
  return new AlopeykError(
    `Alopeyk returned an unexpected response while handling: ${action}. Try again later.`,
    "malformed",
  );
}

function authError(status: 401 | 403, action: string): AlopeykError {
  const reason =
    status === 401
      ? "Alopeyk rejected the access token (HTTP 401)."
      : "Alopeyk denied the request (HTTP 403). The token may be invalid or not allowed here.";
  return new AlopeykError(
    `${reason} While handling: ${action}. Set a valid ALOPEYK_TOKEN in the MCP server environment (request one at ${SETUP_URL}) and check that ALOPEYK_ENVIRONMENT matches the token (production or sandbox), then restart the server. If the token is valid, Alopeyk may be blocking this network or region.`,
    "auth",
    status,
  );
}

function notFoundError(action: string, apiMessage: string | undefined): AlopeykError {
  if (action === "Order status" || action === "Cancel order") {
    return new AlopeykError(
      `Alopeyk could not find that order. Check the order id and that it belongs to this account.${detailSuffix(apiMessage)}`,
      "api",
      404,
    );
  }
  return new AlopeykError(
    `Alopeyk could not find that resource while handling: ${action}.${detailSuffix(apiMessage)}`,
    "api",
    404,
  );
}

function httpError(status: number, action: string, apiMessage: string | undefined): AlopeykError {
  if (status === 429) {
    return new AlopeykError(
      `Alopeyk is rate-limiting requests (HTTP 429) while handling: ${action}. Wait a minute and try again.`,
      "http",
      429,
    );
  }
  if (status === 404) {
    return notFoundError(action, apiMessage);
  }
  return new AlopeykError(
    `Alopeyk returned HTTP ${status} while handling: ${action}.${detailSuffix(apiMessage)}`,
    "http",
    status,
  );
}

function uncertainResponseError(action: string, status?: number): AlopeykError {
  const http = status !== undefined ? ` (HTTP ${status})` : "";
  if (action === "Place order") {
    return new AlopeykError(
      `Alopeyk answered${http} but the server could not read the new order details. The order may already have been placed. Do not retry; check the Alopeyk panel before doing anything else, to avoid a duplicate delivery.`,
      "malformed",
      status,
    );
  }
  if (action === "Cancel order") {
    return new AlopeykError(
      `Alopeyk answered${http} but the server could not read the cancellation details. The cancellation may already have gone through. Do not retry; check alopeyk_get_status first.`,
      "malformed",
      status,
    );
  }
  return new AlopeykError(
    `Alopeyk returned an unreadable response while handling: ${action}. Try again later.`,
    "malformed",
    status,
  );
}

function uncertainServerError(action: string, status: number, apiMessage?: string): AlopeykError {
  if (action === "Place order") {
    return new AlopeykError(
      `Alopeyk returned HTTP ${status} while placing the order. The request was sent once and was not retried, because the order may already have been placed. Check the Alopeyk panel or alopeyk_get_status before trying again; do not retry blindly, to avoid a duplicate delivery.${detailSuffix(apiMessage)}`,
      "http",
      status,
    );
  }
  if (action === "Cancel order") {
    return new AlopeykError(
      `Alopeyk returned HTTP ${status} while cancelling the order. The request was sent once and was not retried. Check alopeyk_get_status before trying again; the order may already be cancelled.${detailSuffix(apiMessage)}`,
      "http",
      status,
    );
  }
  return new AlopeykError(
    `Alopeyk returned HTTP ${status} while handling: ${action}. The request was not retried.${detailSuffix(apiMessage)}`,
    "http",
    status,
  );
}

function networkError(action: string, retried: boolean, error: unknown): AlopeykError {
  const timedOut = error instanceof Error && error.name === "TimeoutError";
  const cause = timedOut
    ? "Alopeyk did not respond within 15 seconds."
    : "Could not reach Alopeyk.";
  if (!retried) {
    if (action === "Place order") {
      return new AlopeykError(
        `${cause} The order request was sent once and was not retried, because it may already have been placed. Check the Alopeyk panel or alopeyk_get_status before trying again; do not retry blindly, to avoid a duplicate delivery.`,
        "network",
      );
    }
    if (action === "Cancel order") {
      return new AlopeykError(
        `${cause} The cancellation request was sent once and was not retried. Check alopeyk_get_status before trying again; the order may already be cancelled.`,
        "network",
      );
    }
    return new AlopeykError(`${cause} The request was not retried. Try again later.`, "network");
  }
  return new AlopeykError(`${cause} Check your connection and try again.`, "network");
}

function extractApiMessage(parsed: Record<string, unknown>): string | undefined {
  const direct = asString(parsed.message);
  if (direct !== undefined) {
    return direct;
  }
  if (isRecord(parsed.object)) {
    return asString(parsed.object.message) ?? asString(parsed.object.error_msg);
  }
  return undefined;
}

function detailSuffix(apiMessage: string | undefined): string {
  if (apiMessage === undefined) {
    return "";
  }
  const safe = redactSecrets(apiMessage).replace(/\s+/g, " ").trim().slice(0, 300);
  return safe.length > 0 ? ` Alopeyk said: "${safe}".` : "";
}

function firstNumber(object: Record<string, unknown>, keys: string[]): number | undefined {
  for (const key of keys) {
    const value = asNumber(object[key]);
    if (value !== undefined) {
      return Math.round(value);
    }
  }
  return undefined;
}

function backoff(attempt: number): number {
  return 300 * 2 ** attempt;
}

function sleep(milliseconds: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, milliseconds);
  });
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function asString(value: unknown): string | undefined {
  return typeof value === "string" && value.trim().length > 0 ? value.trim() : undefined;
}

function asNumber(value: unknown): number | undefined {
  if (typeof value === "number" && Number.isFinite(value)) {
    return value;
  }
  if (typeof value === "string" && value.trim() !== "") {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : undefined;
  }
  return undefined;
}

function asId(value: unknown): string | undefined {
  if (typeof value === "number" && Number.isFinite(value)) {
    return String(value);
  }
  if (typeof value === "string" && value.trim() !== "") {
    return value.trim();
  }
  return undefined;
}
