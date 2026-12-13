import { NeshanError } from "./client.js";

export interface LatLng {
  lat: number;
  lng: number;
}

/**
 * Accept both "lat,lng" strings and objects with separate numeric fields.
 * Reject empty, non-numeric, and out-of-range values with an actionable message.
 */
export function parseLatLng(value: string | { lat: number; lng: number }, field: string): LatLng {
  let lat: number;
  let lng: number;

  if (typeof value === "string") {
    const text = value.trim();
    if (text === "") {
      throw new NeshanError(
        `${field} is empty. Pass coordinates as "lat,lng", for example "35.7000,51.4000".`,
      );
    }
    const parts = text.split(",");
    if (parts.length !== 2) {
      throw new NeshanError(
        `${field} must be exactly two numbers separated by a comma ("lat,lng"), for example "35.7000,51.4000".`,
      );
    }
    const latText = parts[0]?.trim() ?? "";
    const lngText = parts[1]?.trim() ?? "";
    if (latText === "" || lngText === "") {
      throw new NeshanError(
        `${field} has an empty part. Pass coordinates as "lat,lng", for example "35.7000,51.4000".`,
      );
    }
    lat = Number(latText);
    lng = Number(lngText);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
      throw new NeshanError(
        `${field} is not numeric "${text}". Pass decimal coordinates as "lat,lng", for example "35.7000,51.4000".`,
      );
    }
  } else {
    if (value === null || typeof value !== "object") {
      throw new NeshanError(
        `${field} must be a "lat,lng" string or an object with numeric lat and lng fields.`,
      );
    }
    lat = value.lat;
    lng = value.lng;
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
      throw new NeshanError(
        `${field} needs finite numeric lat and lng fields, for example {"lat": 35.7000, "lng": 51.4000}.`,
      );
    }
  }

  if (lat < -90 || lat > 90) {
    throw new NeshanError(
      `${field} latitude ${lat} is out of range; it must be between -90 and 90.`,
    );
  }
  if (lng < -180 || lng > 180) {
    throw new NeshanError(
      `${field} longitude ${lng} is out of range; it must be between -180 and 180.`,
    );
  }

  return { lat, lng };
}

/** Format a point the way the Neshan API expects it in query parameters. */
export function formatLatLng(point: LatLng): string {
  return `${point.lat},${point.lng}`;
}

/** Resolve either a "lat,lng" string or separate lat/lng numbers. */
export function resolveLocation(
  location: string | undefined,
  lat: number | undefined,
  lng: number | undefined,
  field: string,
): LatLng {
  if (location !== undefined && location.trim() !== "") {
    return parseLatLng(location, field);
  }
  if (lat !== undefined || lng !== undefined) {
    if (lat === undefined || lng === undefined) {
      throw new NeshanError(
        `${field} needs both lat and lng. Pass a "lat,lng" string in location, or both lat and lng numbers.`,
      );
    }
    return parseLatLng({ lat, lng }, field);
  }
  throw new NeshanError(
    `${field} is required. Pass a "lat,lng" string in location, or both lat and lng numbers.`,
  );
}

/** Great-circle distance in metres, used only for local radius filtering. */
export function haversineMeters(from: LatLng, to: LatLng): number {
  const earthRadiusMeters = 6_371_008.8;
  const toRadians = (degrees: number): number => (degrees * Math.PI) / 180;
  const deltaLat = toRadians(to.lat - from.lat);
  const deltaLng = toRadians(to.lng - from.lng);
  const a =
    Math.sin(deltaLat / 2) ** 2 +
    Math.cos(toRadians(from.lat)) * Math.cos(toRadians(to.lat)) * Math.sin(deltaLng / 2) ** 2;
  return Math.round(2 * earthRadiusMeters * Math.asin(Math.sqrt(a)));
}
