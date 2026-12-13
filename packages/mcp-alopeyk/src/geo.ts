import { createHash } from "node:crypto";
import type { Coordinates } from "./types.js";

const PERSIAN_DIGITS = "۰۱۲۳۴۵۶۷۸۹";
const ARABIC_DIGITS = "٠١٢٣٤٥٦٧٨٩";

/** Convert Persian and Arabic-Indic digits to Latin digits. */
export function normalizeDigits(value: string): string {
  let output = "";
  for (const character of value) {
    const persian = PERSIAN_DIGITS.indexOf(character);
    if (persian >= 0) {
      output += String(persian);
      continue;
    }
    const arabic = ARABIC_DIGITS.indexOf(character);
    output += arabic >= 0 ? String(arabic) : character;
  }
  return output;
}

/**
 * Parse a strict "lat,lng" pair. Returns undefined for addresses and for
 * out-of-range values, so a typo never becomes a coordinate silently.
 */
export function parseCoordinates(value: string): Coordinates | undefined {
  const normalized = normalizeDigits(value).trim();
  const match = /^(-?\d{1,3}(?:\.\d+)?)\s*,\s*(-?\d{1,3}(?:\.\d+)?)$/.exec(normalized);
  if (match === null) {
    return undefined;
  }

  const lat = Number(match[1]);
  const lng = Number(match[2]);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
    return undefined;
  }
  if (lat < -90 || lat > 90 || lng < -180 || lng > 180) {
    return undefined;
  }
  return { lat, lng };
}

/** Great-circle distance in metres. */
export function haversineMeters(from: Coordinates, to: Coordinates): number {
  const earthRadius = 6_371_000;
  const toRadians = (degrees: number): number => (degrees * Math.PI) / 180;
  const deltaLat = toRadians(to.lat - from.lat);
  const deltaLng = toRadians(to.lng - from.lng);
  const a =
    Math.sin(deltaLat / 2) ** 2 +
    Math.cos(toRadians(from.lat)) * Math.cos(toRadians(to.lat)) * Math.sin(deltaLng / 2) ** 2;
  return Math.round(2 * earthRadius * Math.asin(Math.sqrt(a)));
}

/**
 * Deterministic fake coordinates around Tehran for the mock backend. The same
 * text always resolves to the same point, so mock quotes are reproducible.
 */
export function mockCoordinatesFor(value: string): Coordinates {
  const digest = createHash("sha256").update(value.trim().toLowerCase()).digest();
  const latOffset = digest.readUInt32BE(0) % 1000;
  const lngOffset = digest.readUInt32BE(4) % 1000;
  return {
    lat: Number((35.7 + (latOffset / 1000) * 0.08).toFixed(6)),
    lng: Number((51.35 + (lngOffset / 1000) * 0.1).toFixed(6)),
  };
}

/** Keep enough digits to identify an account without exposing the full number. */
export function maskPhone(value: string | null | undefined): string | null {
  if (value === null || value === undefined) {
    return null;
  }
  const digits = normalizeDigits(value).replace(/\D/g, "");
  if (digits.length < 6) {
    return "****";
  }
  return `${digits.slice(0, 4)}***${digits.slice(-2)}`;
}

/**
 * Mask a phone number that may appear inside untrusted API error text.
 * Deliberately conservative: matches Iranian mobile and long digit runs.
 */
export function maskPhonesInText(value: string): string {
  return value
    .replace(/\+?98\d{10}\b/g, "****")
    .replace(/\b0?9\d{9}\b/g, "****")
    .replace(/\b\d{8,}\b/g, "****");
}
