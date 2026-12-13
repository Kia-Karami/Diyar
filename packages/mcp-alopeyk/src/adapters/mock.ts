import { haversineMeters, maskPhone, mockCoordinatesFor, parseCoordinates } from "../geo.js";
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

const MOCK_SOURCE = "mock:alopeyk";

const MOCK_PRICING: Record<VehicleType, { baseToman: number; perKmToman: number }> = {
  motorbike: { baseToman: 18_000, perKmToman: 5_500 },
  motor_taxi: { baseToman: 25_000, perKmToman: 7_500 },
  cargo: { baseToman: 45_000, perKmToman: 11_000 },
  cargo_s: { baseToman: 30_000, perKmToman: 9_000 },
  car: { baseToman: 55_000, perKmToman: 14_000 },
};

interface MockOrder {
  id: string;
  status: string;
  priceToman: number;
  createdAt: string;
  distanceMeters: number;
  durationSeconds: number;
  statusReads: number;
}

/**
 * In-memory simulated Alopeyk. Nothing leaves the machine. Prices and
 * coordinates are deterministic placeholders, not real Alopeyk data.
 */
export class MockAlopeykAdapter implements AlopeykAdapter {
  readonly backend: Backend = "mock";
  private readonly now: () => number;
  private readonly orders = new Map<string, MockOrder>();
  private nextOrderId = 1001;

  constructor(options: { now?: () => number } = {}) {
    this.now = options.now ?? (() => Date.now());
  }

  async getQuote(input: {
    origin: string;
    destination: string;
    vehicle: VehicleType;
  }): Promise<QuoteDraft> {
    const origin = this.resolvePlace(input.origin);
    const destination = this.resolvePlace(input.destination);
    const rawDistance = haversineMeters(origin, destination);
    const distanceMeters = Math.max(rawDistance, 800);
    const pricing = MOCK_PRICING[input.vehicle];
    const price = roundToThousand(pricing.baseToman + (distanceMeters / 1000) * pricing.perKmToman);
    const durationSeconds = Math.round(distanceMeters / (25_000 / 3600)) + 240;

    return {
      origin,
      destination,
      vehicle: input.vehicle,
      price_toman: price,
      price_before_discount_toman: price,
      discount_toman: 0,
      price_with_return_toman: null,
      duration_seconds: durationSeconds,
      distance_meters: distanceMeters,
      source: MOCK_SOURCE,
      retrieved_at: new Date(this.now()).toISOString(),
      notes: [
        "Mock backend: this is a simulated Alopeyk quote. No real price was requested and no delivery will happen.",
      ],
    };
  }

  async requestOrder(quote: StoredQuote): Promise<OrderReceipt> {
    const id = `MOCK-${this.nextOrderId}`;
    this.nextOrderId += 1;
    const createdAt = new Date(this.now()).toISOString();
    const order: MockOrder = {
      id,
      status: "searching",
      priceToman: quote.price_toman,
      createdAt,
      distanceMeters: quote.distance_meters ?? 0,
      durationSeconds: quote.duration_seconds ?? 0,
      statusReads: 0,
    };
    this.orders.set(id, order);

    return {
      order_id: id,
      status: order.status,
      price_toman: order.priceToman,
      price_before_discount_toman: order.priceToman,
      invoice_number: `MOCK-${this.nextOrderId - 1}`,
      duration_seconds: order.durationSeconds,
      distance_meters: order.distanceMeters,
      created_at: createdAt,
      source: MOCK_SOURCE,
      retrieved_at: createdAt,
      notes: ["Mock backend: no real Alopeyk order was placed."],
    };
  }

  async getStatus(orderId: string): Promise<OrderStatus> {
    const order = this.orders.get(orderId);
    if (order === undefined) {
      throw new Error(
        `Mock order ${sanitize(orderId)} was not found in this server process. Mock orders reset when the server restarts.`,
      );
    }

    order.statusReads += 1;
    if (order.status === "searching" && order.statusReads >= 2) {
      order.status = "accepted";
    } else if (order.status === "accepted" && order.statusReads >= 3) {
      order.status = "picking";
    } else if (order.status === "picking" && order.statusReads >= 4) {
      order.status = "delivering";
    } else if (order.status === "delivering" && order.statusReads >= 5) {
      order.status = "delivered";
    }

    const hasCourier = ["accepted", "picking", "delivering", "delivered"].includes(order.status);
    const etaSeconds = order.status === "delivered" ? null : 300;

    return {
      order_id: order.id,
      status: order.status,
      progress:
        order.status === "delivered"
          ? 1
          : order.status === "delivering"
            ? 0.6
            : hasCourier
              ? 0.2
              : 0,
      price_toman: order.priceToman,
      distance_meters: order.distanceMeters,
      duration_seconds: order.durationSeconds,
      courier: hasCourier
        ? {
            name: "Mock Courier",
            phone_masked: maskPhone("09120000000"),
            plate_number: "00-000-00",
            rating: "5.0",
            vehicle: "Mock motorcycle",
          }
        : null,
      eta:
        etaSeconds === null
          ? null
          : {
              seconds: etaSeconds,
              minutes: Math.ceil(etaSeconds / 60),
              action: "pickup",
              distance_meters: 1500,
              updated_at: new Date(this.now()).toISOString(),
            },
      timestamps: {
        created_at: order.createdAt,
        launched_at: order.createdAt,
        accepted_at: hasCourier ? new Date(this.now()).toISOString() : null,
        picking_at: null,
        delivering_at: null,
        delivered_at: order.status === "delivered" ? new Date(this.now()).toISOString() : null,
        finished_at: null,
        stopped_at: null,
        scheduled_at: null,
        updated_at: new Date(this.now()).toISOString(),
      },
      next_address: hasCourier ? { type: "destination", status: "pending" } : null,
      source: MOCK_SOURCE,
      retrieved_at: new Date(this.now()).toISOString(),
    };
  }

  async cancelOrder(orderId: string): Promise<CancelReceipt> {
    const order = this.orders.get(orderId);
    if (order === undefined) {
      throw new Error(
        `Mock order ${sanitize(orderId)} was not found in this server process. Mock orders reset when the server restarts.`,
      );
    }
    if (order.status === "delivered" || order.status === "finished") {
      throw new Error(`Mock order ${order.id} is already ${order.status}; it cannot be cancelled.`);
    }

    order.status = "cancelled";
    return {
      order_id: order.id,
      status: "cancelled",
      fee_toman: 0,
      fee_source: "mock",
      source: MOCK_SOURCE,
      retrieved_at: new Date(this.now()).toISOString(),
    };
  }

  async getAccountStatus(): Promise<AccountStatus> {
    return {
      logged_in: true,
      account: {
        id: "mock-account",
        name: "Mock Alopeyk account",
        phone_masked: null,
        credit_toman: 1_000_000,
      },
      reason: null,
      detail: "The mock backend does not use a real Alopeyk account or token.",
      source: MOCK_SOURCE,
      retrieved_at: new Date(this.now()).toISOString(),
    };
  }

  private resolvePlace(value: string): ResolvedPlace {
    const text = value.trim();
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

    const mock = mockCoordinatesFor(text);
    return {
      ...mock,
      label: `mock location for "${sanitize(text)}"`,
      city: "tehran",
      region: null,
      ambiguous: false,
      alternatives: [],
      resolved_by: "mock",
    };
  }
}

function roundToThousand(value: number): number {
  return Math.max(1_000, Math.round(value / 1000) * 1000);
}

function sanitize(value: string): string {
  let stripped = "";
  for (const character of value) {
    const code = character.codePointAt(0) ?? 0;
    stripped += code <= 0x1f || code === 0x7f ? " " : character;
  }
  return stripped.replace(/\s+/g, " ").trim().slice(0, 120);
}
