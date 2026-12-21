import type { LatLng } from "./types";

const PAIR = /^\s*(-?\d{1,3}(?:\.\d+)?)\s*[, ]\s*(-?\d{1,3}(?:\.\d+)?)\s*$/;
// Rough box around India, used to spot swapped coordinates (NB-2).
const INDIA = { minLat: 6, maxLat: 37.5, minLng: 68, maxLng: 98 };
const inIndia = (p: LatLng) => p.lat >= INDIA.minLat && p.lat <= INDIA.maxLat && p.lng >= INDIA.minLng && p.lng <= INDIA.maxLng;

export type ParsedCoords = { point: LatLng; swappedSuggestion?: LatLng } | null;

/** Accepts "18.52, 73.85" and "18.52 73.85" (NB-9). */
export function parseCoordinates(text: string): ParsedCoords {
  const m = PAIR.exec(text);
  if (!m) return null;
  const lat = Number(m[1]);
  const lng = Number(m[2]);
  if (Math.abs(lat) > 90 || Math.abs(lng) > 180) {
    if (Math.abs(lng) <= 90 && Math.abs(lat) <= 180) return { point: { lat: lng, lng: lat } };
    return null;
  }
  const point = { lat: round6(lat), lng: round6(lng) };
  const swapped = { lat: point.lng, lng: point.lat };
  if (!inIndia(point) && Math.abs(swapped.lat) <= 90 && inIndia(swapped)) return { point, swappedSuggestion: swapped };
  return { point };
}

export const round6 = (v: number) => Math.round(v * 1e6) / 1e6;

export function snapBbox(b: { west: number; south: number; east: number; north: number }): string {
  // Snap to a ~1 km grid so small pans reuse cached responses.
  const f = (v: number, dir: "down" | "up") => (dir === "down" ? Math.floor(v * 100) / 100 : Math.ceil(v * 100) / 100);
  return [f(b.west, "down"), f(b.south, "down"), f(b.east, "up"), f(b.north, "up")].join(",");
}

export function isNearSeededCities(p: LatLng): boolean {
  const pune = { lat: 18.5204, lng: 73.8567 };
  const nashik = { lat: 19.9975, lng: 73.7898 };
  const d = (a: LatLng, b: LatLng) => Math.hypot(a.lat - b.lat, (a.lng - b.lng) * Math.cos((a.lat * Math.PI) / 180)) * 111;
  return d(p, pune) < 60 || d(p, nashik) < 60;
}
