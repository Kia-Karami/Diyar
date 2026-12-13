import {
  AlopeykError,
  DOCS_URL,
  SETUP_URL,
  SOURCE,
  cancelOrder,
  createOrder,
  fetchOrder,
  fetchProfile,
  fetchPrice,
  getToken,
  searchPlaces,
} from "../client.js";
import { parseCoordinates } from "../geo.js";
import type {
  AccountStatus,
  AlopeykAdapter,
  Backend,
  CancelReceipt,
  OrderReceipt,
  OrderStatus,
  QuoteDraft,
  ResolvedPlace,
  StoredQuote,
  VehicleType,
} from "../types.js";

const MAX_ADDRESS_LENGTH = 500;

/** Real Alopeyk backend. Uses the user's own ALOPEYK_TOKEN. */
export class RealAlopeykAdapter implements AlopeykAdapter {
  readonly backend: Backend = "real";

  async getQuote(input: {
    origin: string;
    destination: string;
    vehicle: VehicleType;
  }): Promise<QuoteDraft> {
    const origin = await resolvePlace(input.origin);
    const destination = await resolvePlace(input.destination);
    const price = await fetchPrice({
      transportType: input.vehicle,
      origin,
      destination,
    });

    const notes = [
      "Price was calculated by Alopeyk and is in Toman. Show it to the user before ordering.",
    ];
    if (
      price.data.price_before_discount_toman !== null &&
      price.data.price_before_discount_toman !== price.data.price_toman
    ) {
      notes.push(
        `Alopeyk's list price was ${price.data.price_before_discount_toman} Toman; the payable price after discount is ${price.data.price_toman} Toman.`,
      );
    }
    if (origin.ambiguous || destination.ambiguous) {
      notes.push(
        "Alopeyk returned multiple location matches. Confirm the resolved origin and destination with the user before ordering.",
      );
    }

    return {
      origin,
      destination,
      vehicle: input.vehicle,
      price_toman: price.data.price_toman,
      price_before_discount_toman: price.data.price_before_discount_toman,
      discount_toman: price.data.discount_toman,
      price_with_return_toman: price.data.price_with_return_toman,
      duration_seconds: price.data.duration_seconds,
      distance_meters: price.data.distance_meters,
      source: SOURCE,
      retrieved_at: price.retrieved_at,
      notes,
    };
  }

  async requestOrder(quote: StoredQuote): Promise<OrderReceipt> {
    const receipt = await createOrder({
      transportType: quote.vehicle,
      origin: quote.origin,
      destination: quote.destination,
    });
    return { ...receipt.data, retrieved_at: receipt.retrieved_at };
  }

  async getStatus(orderId: string): Promise<OrderStatus> {
    const id = requireOrderId(orderId);
    const status = await fetchOrder(id);
    return {
      ...status.data,
      retrieved_at: status.retrieved_at,
      // Keep the label computed from the same status the API returned.
      status: status.data.status,
    };
  }

  async cancelOrder(orderId: string): Promise<CancelReceipt> {
    const id = requireOrderId(orderId);
    const result = await cancelOrder(id);
    return { ...result.data, retrieved_at: result.retrieved_at };
  }

  async getAccountStatus(): Promise<AccountStatus> {
    if (getToken() === undefined) {
      return {
        logged_in: false,
        account: null,
        reason: "missing_token",
        detail: `ALOPEYK_TOKEN is not set. Request an Alopeyk API access token from ${SETUP_URL} (documentation: ${DOCS_URL}), set ALOPEYK_TOKEN in the MCP server environment, and restart the server.`,
        source: SOURCE,
        retrieved_at: new Date().toISOString(),
      };
    }

    try {
      const profile = await fetchProfile();
      return {
        logged_in: true,
        account: profile.data,
        reason: null,
        detail: null,
        source: SOURCE,
        retrieved_at: profile.retrieved_at,
      };
    } catch (error) {
      if (error instanceof AlopeykError && (error.status === 401 || error.status === 403)) {
        return {
          logged_in: false,
          account: null,
          reason: "token_rejected",
          detail: error.message,
          source: SOURCE,
          retrieved_at: new Date().toISOString(),
        };
      }
      throw error;
    }
  }
}

async function resolvePlace(value: string): Promise<ResolvedPlace> {
  const text = value.trim();
  if (text.length === 0) {
    throw new AlopeykError(
      "Origin and destination must not be empty. Pass a street address or 'lat,lng'.",
      "validation",
    );
  }
  if (text.length > MAX_ADDRESS_LENGTH) {
    throw new AlopeykError(
      `The address is longer than ${MAX_ADDRESS_LENGTH} characters. Shorten it or pass 'lat,lng'.`,
      "validation",
    );
  }

  const coordinates = parseCoordinates(text);
  if (coordinates !== undefined) {
    return {
      ...coordinates,
      label: `${coordinates.lat},${coordinates.lng}`,
      city: null,
      region: null,
      ambiguous: false,
      alternatives: [],
      resolved_by: "coordinates",
    };
  }

  const results = await searchPlaces(text);
  const first = results.data[0];
  if (first === undefined) {
    throw new AlopeykError(
      `No Alopeyk location matched "${text.slice(0, 120)}". Pass coordinates as 'lat,lng', or use a more specific landmark or street name.`,
      "validation",
    );
  }

  return {
    lat: first.lat,
    lng: first.lng,
    label: first.title,
    city: first.city,
    region: first.region,
    ambiguous: results.data.length > 1,
    alternatives: results.data.slice(1, 4).map((item) => ({
      title: item.title,
      region: item.region,
      city: item.city,
      lat: item.lat,
      lng: item.lng,
    })),
    resolved_by: "alopeyk-locations",
  };
}

function requireOrderId(value: string): string {
  const id = value.trim();
  if (!/^\d{1,20}$/.test(id)) {
    throw new AlopeykError(
      "Alopeyk order ids are numeric. Pass the id returned by alopeyk_request_order (for example 300).",
      "validation",
    );
  }
  return id;
}
