export const VEHICLE_TYPES = ["motorbike", "motor_taxi", "cargo", "cargo_s", "car"] as const;

export type VehicleType = (typeof VEHICLE_TYPES)[number];

export const VEHICLE_LABELS: Record<VehicleType, string> = {
  motorbike: "Motorbike (parcel delivery)",
  motor_taxi: "Motor taxi (passenger)",
  cargo: "Cargo",
  cargo_s: "Small cargo",
  car: "Car",
};

export type Backend = "mock" | "real";

export interface Coordinates {
  lat: number;
  lng: number;
}

export interface PlaceAlternative {
  title: string;
  region: string | null;
  city: string | null;
  lat: number;
  lng: number;
}

export interface ResolvedPlace extends Coordinates {
  /** Human-readable label from the user's input or Alopeyk's location search. */
  label: string;
  city: string | null;
  region: string | null;
  /** True when Alopeyk returned more than one plausible match. */
  ambiguous: boolean;
  alternatives: PlaceAlternative[];
  resolved_by: "coordinates" | "alopeyk-locations" | "mock";
}

export interface QuoteDraft {
  origin: ResolvedPlace;
  destination: ResolvedPlace;
  vehicle: VehicleType;
  price_toman: number;
  price_before_discount_toman: number | null;
  discount_toman: number | null;
  price_with_return_toman: number | null;
  duration_seconds: number | null;
  distance_meters: number | null;
  source: string;
  retrieved_at: string;
  notes: string[];
}

export interface StoredQuote extends QuoteDraft {
  quote_id: string;
  created_at_ms: number;
  expires_at_ms: number;
  used_at_ms?: number;
}

export interface OrderReceipt {
  order_id: string;
  status: string;
  price_toman: number | null;
  price_before_discount_toman: number | null;
  invoice_number: string | null;
  duration_seconds: number | null;
  distance_meters: number | null;
  created_at: string | null;
  source: string;
  retrieved_at: string;
  notes: string[];
}

export interface CourierInfo {
  name: string | null;
  phone_masked: string | null;
  plate_number: string | null;
  rating: string | null;
  vehicle: string | null;
}

export interface EtaInfo {
  minutes: number | null;
  seconds: number | null;
  action: string | null;
  distance_meters: number | null;
  updated_at: string | null;
}

export interface OrderStatus {
  order_id: string;
  status: string;
  progress: number | null;
  price_toman: number | null;
  distance_meters: number | null;
  duration_seconds: number | null;
  courier: CourierInfo | null;
  eta: EtaInfo | null;
  timestamps: Record<string, string | null>;
  next_address: { type: string | null; status: string | null } | null;
  source: string;
  retrieved_at: string;
}

export interface CancelReceipt {
  order_id: string;
  status: string;
  fee_toman: number | null;
  fee_source: "api" | "none_reported" | "mock";
  source: string;
  retrieved_at: string;
}

export interface AccountInfo {
  id: string | null;
  name: string | null;
  phone_masked: string | null;
  credit_toman: number | null;
}

export interface AccountStatus {
  logged_in: boolean;
  account: AccountInfo | null;
  reason: string | null;
  detail: string | null;
  source: string;
  retrieved_at: string;
}

export interface AlopeykAdapter {
  readonly backend: Backend;
  getQuote(input: {
    origin: string;
    destination: string;
    vehicle: VehicleType;
  }): Promise<QuoteDraft>;
  requestOrder(quote: StoredQuote): Promise<OrderReceipt>;
  getStatus(orderId: string): Promise<OrderStatus>;
  cancelOrder(orderId: string): Promise<CancelReceipt>;
  getAccountStatus(): Promise<AccountStatus>;
}
