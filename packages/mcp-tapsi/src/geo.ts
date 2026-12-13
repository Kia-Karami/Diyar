import type { LatLng, Point } from "./types.js";

export type LocationInput =
  | string
  | {
      lat: number;
      lng: number;
      label?: string;
    };

/** Great-circle distance in kilometres. */
export function haversineKm(a: LatLng, b: LatLng): number {
  const earthKm = 6371;
  const rad = (degrees: number) => (degrees * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const lat1 = rad(a.lat);
  const lat2 = rad(b.lat);
  const h = Math.sin(dLat / 2) ** 2 + Math.sin(dLng / 2) ** 2 * Math.cos(lat1) * Math.cos(lat2);
  return 2 * earthKm * Math.asin(Math.min(1, Math.sqrt(h)));
}

/**
 * Accepts "lat,lng" (optionally "lat,lng,label") or {lat,lng,label}. The label
 * is only used for display; Tapsi quotes are always requested with coordinates.
 */
export function parsePoint(input: LocationInput, name: string): Point {
  if (typeof input === "string") {
    const parts = input
      .split(",")
      .map((part) => part.trim())
      .filter((part) => part !== "");
    if (parts.length < 2) {
      throw new Error(
        `${name} must be "lat,lng" (for example "35.70095,51.39115") or an object with lat and lng.`,
      );
    }
    const lat = Number(parts[0]);
    const lng = Number(parts[1]);
    assertCoordinate(lat, lng, name);
    const label = parts.slice(2).join(",").trim() || `${lat},${lng}`;
    return { lat, lng, label };
  }

  assertCoordinate(input.lat, input.lng, name);
  return {
    lat: input.lat,
    lng: input.lng,
    label: input.label?.trim() || `${input.lat},${input.lng}`,
  };
}

function assertCoordinate(lat: number, lng: number, name: string): void {
  if (!Number.isFinite(lat) || lat < -90 || lat > 90) {
    throw new Error(`${name} latitude must be a number between -90 and 90.`);
  }
  if (!Number.isFinite(lng) || lng < -180 || lng > 180) {
    throw new Error(`${name} longitude must be a number between -180 and 180.`);
  }
}

export function roundPoint(point: LatLng): LatLng {
  return {
    lat: Math.round(point.lat * 1e5) / 1e5,
    lng: Math.round(point.lng * 1e5) / 1e5,
  };
}

/** Linear interpolation between two points; used by the mock driver. */
export function lerpPoint(a: LatLng, b: LatLng, progress: number): LatLng {
  const p = Math.max(0, Math.min(1, progress));
  return {
    lat: a.lat + (b.lat - a.lat) * p,
    lng: a.lng + (b.lng - a.lng) * p,
  };
}

/** A point roughly `km` away from `p` in a random direction. */
export function offsetPoint(p: LatLng, km: number, random: () => number): LatLng {
  const angle = random() * 2 * Math.PI;
  const dLat = (km / 111) * Math.cos(angle);
  const dLng = (km / (111 * Math.cos((p.lat * Math.PI) / 180))) * Math.sin(angle);
  return { lat: p.lat + dLat, lng: p.lng + dLng };
}
