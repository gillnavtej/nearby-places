import { describe, expect, it } from "vitest";
import { formatDistance, haversineKm, phoneHref, relativeTime, safeUrl } from "@/lib/format";

describe("formatDistance", () => {
  it("shows metres under 1 km", () => {
    expect(formatDistance(0.47)).toBe("470 m");
    expect(formatDistance(0)).toBe("0 m");
  });
  it("shows one decimal under 10 km and whole km above", () => {
    expect(formatDistance(1.234)).toBe("1.2 km");
    expect(formatDistance(23.6)).toBe("24 km");
  });
  it("returns null for missing values", () => {
    expect(formatDistance(null)).toBeNull();
    expect(formatDistance(undefined)).toBeNull();
    expect(formatDistance(Number.NaN)).toBeNull();
  });
});

describe("haversineKm", () => {
  it("is zero for the same point", () => {
    expect(haversineKm({ lat: 18.52, lng: 73.85 }, { lat: 18.52, lng: 73.85 })).toBe(0);
  });
  it("matches the known Pune–Nashik distance (~165 km)", () => {
    const d = haversineKm({ lat: 18.5204, lng: 73.8567 }, { lat: 19.9975, lng: 73.7898 });
    expect(d).toBeGreaterThan(160);
    expect(d).toBeLessThan(170);
  });
});

describe("phoneHref", () => {
  it("builds tel: links from phone-like text", () => {
    expect(phoneHref("+91 20 1234 5678")).toBe("tel:+912012345678");
  });
  it("rejects non-phones", () => {
    expect(phoneHref("call me")).toBeNull();
    expect(phoneHref(12345)).toBeNull();
  });
});

describe("safeUrl (DET-6)", () => {
  it("keeps http(s) links and adds https:// to bare domains", () => {
    expect(safeUrl("https://example.com/a")).toBe("https://example.com/a");
    expect(safeUrl("example.com")).toBe("https://example.com");
  });
  it("blocks other schemes", () => {
    expect(safeUrl("javascript:alert(1)")).toBeNull();
    expect(safeUrl("data:text/html,hi")).toBeNull();
    expect(safeUrl("")).toBeNull();
  });
});

describe("relativeTime", () => {
  it("says just now for recent times", () => {
    expect(relativeTime(new Date().toISOString())).toBe("just now");
  });
  it("uses minutes and days", () => {
    expect(relativeTime(new Date(Date.now() - 5 * 60_000).toISOString())).toBe("5 minutes ago");
    expect(relativeTime(new Date(Date.now() - 2 * 86_400_000).toISOString())).toBe("2 days ago");
  });
});
