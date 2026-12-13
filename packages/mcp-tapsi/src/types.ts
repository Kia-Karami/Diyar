export interface LatLng {
  lat: number;
  lng: number;
}

/** A resolved pickup or drop-off point. */
export interface Point extends LatLng {
  label: string;
}

export type RideStatus =
  | "searching"
  | "driver_assigned"
  | "driver_arrived"
  | "on_trip"
  | "completed"
  | "cancelled"
  | "no_driver_found";

/** One service option returned by Tapsi's ride preview. */
export interface Quote {
  quoteId: string;
  serviceKey: string;
  serviceName: string;
  origin: Point;
  destination: Point;
  /** What the passenger pays, in Toman (IRT), as Tapsi's web app shows it. */
  priceToman: number;
  /** Discount already reflected in priceToman, in Toman. */
  discountToman: number;
  pickupEtaMinutes: number | null;
  tripMinutes: number | null;
  etaSource: "mock" | "service" | "transparency" | "unavailable";
  expiresAt: string;
}

export interface Driver {
  name: string;
  rating: number | null;
  car: string;
  color: string;
  plate: string;
  location?: LatLng;
}

export interface Ride {
  rideId: string;
  status: RideStatus;
  serviceKey: string;
  serviceName?: string;
  origin: Point;
  destination: Point;
  priceToman: number;
  requestedAt: string;
  driver?: Driver;
  pickupEtaMinutes?: number | null;
  dropoffEtaMinutes?: number | null;
  /** Human-readable status text from Tapsi, when it sends one. */
  statusText?: string;
  cancellationFeeToman?: number | null;
  cancellationReason?: string;
  completedAt?: string;
  cancelledAt?: string;
}

export interface CancelResult {
  ride: Ride;
  /** null means Tapsi did not report a fee; it is not the same as zero. */
  feeToman: number | null;
  feeReported: boolean;
}
