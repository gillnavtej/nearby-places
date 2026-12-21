export function formatDistance(km: number | null | undefined): string | null {
  if (km === null || km === undefined || Number.isNaN(km)) return null;
  if (km < 1) return `${Math.round(km * 1000)} m`;
  return `${km < 10 ? km.toFixed(1) : Math.round(km)} km`;
}

export function haversineKm(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const R = 6371.0088;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

export function relativeTime(iso: string): string {
  const diff = (Date.now() - new Date(iso).getTime()) / 1000;
  const units: [number, string][] = [[60, "second"], [60, "minute"], [24, "hour"], [30, "day"], [12, "month"], [Infinity, "year"]];
  let value = diff;
  for (const [step, unit] of units) {
    if (Math.abs(value) < step) {
      const v = Math.max(1, Math.round(value));
      return unit === "second" ? "just now" : `${v} ${unit}${v === 1 ? "" : "s"} ago`;
    }
    value /= step;
  }
  return "";
}

const PHONE = /^\+?[\d\s\-()]{6,20}$/;
export function phoneHref(value: unknown): string | null {
  return typeof value === "string" && PHONE.test(value.trim()) ? `tel:${value.replace(/[^\d+]/g, "")}` : null;
}

/** DET-6: only http(s) links; add https:// when missing. */
export function safeUrl(value: unknown): string | null {
  if (typeof value !== "string" || !value.trim()) return null;
  const v = value.trim();
  if (/^https?:\/\//i.test(v)) return v;
  if (/^[a-z][a-z0-9+.-]*:/i.test(v)) return null;
  return /^[\w-]+(\.[\w-]+)+/.test(v) ? `https://${v}` : null;
}
