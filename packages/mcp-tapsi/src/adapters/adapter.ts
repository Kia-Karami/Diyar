import type { CancelResult, Point, Quote, Ride } from "../types.js";

/**
 * Everything the MCP tools need from Tapsi. The mock backend and the
 * experimental real backend implement the same shape, so the safety checks
 * in server.ts apply to both.
 */
export interface TapsiAdapter {
  readonly name: "mock" | "real";
  isLoggedIn(): boolean;

  /** Mock only: starts/ends a simulated session. Real login uses BrowserLogin. */
  login?(): Promise<void>;
  logout?(): Promise<void>;

  getQuotes(origin: Point, destination: Point, services?: string[]): Promise<Quote[]>;
  getQuote(quoteId: string): Promise<Quote | undefined>;
  requestRide(quoteId: string): Promise<Ride>;
  getRide(rideId: string): Promise<Ride | undefined>;
  getActiveRide(): Promise<Ride | undefined>;
  cancelRide(rideId: string, reason?: string): Promise<CancelResult>;
  listRides(limit: number): Promise<Ride[]>;
}
