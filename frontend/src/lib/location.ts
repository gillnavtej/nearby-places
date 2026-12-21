"use client";
import { GEO_TIMEOUT_MS } from "./config";

export type GeoResult = { lat: number; lng: number; accuracy: number };

/** LOC-1/2/3: one-shot location with an 8 s timeout; never watches continuously. */
export function locate(): Promise<GeoResult> {
  return new Promise((resolve, reject) => {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      reject(new Error("unavailable"));
      return;
    }
    if (!window.isSecureContext) {
      reject(new Error("insecure"));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => resolve({ lat: pos.coords.latitude, lng: pos.coords.longitude, accuracy: pos.coords.accuracy }),
      (err) => reject(new Error(err.code === err.PERMISSION_DENIED ? "denied" : "timeout")),
      { enableHighAccuracy: false, timeout: GEO_TIMEOUT_MS, maximumAge: 60_000 },
    );
  });
}

export function rememberView(v: { lat: number; lng: number; zoom: number }) {
  try {
    localStorage.setItem("lastView", JSON.stringify(v));
  } catch {}
}
export function lastView(): { lat: number; lng: number; zoom: number } | null {
  try {
    const raw = localStorage.getItem("lastView");
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}
