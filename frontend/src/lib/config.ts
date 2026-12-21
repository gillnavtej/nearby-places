// Same-origin by default: Next.js forwards /api/v1 to Django (see next.config.ts).
export const API_URL = (process.env.NEXT_PUBLIC_API_URL || "/api/v1").replace(/\/$/, "");

export const CITIES = {
  pune: { name: "Pune", lat: 18.5204, lng: 73.8567, zoom: 13 },
  nashik: { name: "Nashik", lat: 19.9975, lng: 73.7898, zoom: 13 },
} as const;
export type CityKey = keyof typeof CITIES;

export const RADIUS = { min: 0.5, max: 50, step: 0.5, default: 5 };
export const REQUEST_TIMEOUT_MS = 10_000; // NET-3
export const GEO_TIMEOUT_MS = 8_000; // LOC-2
