import { describe, expect, it } from "vitest";
import { isNearSeededCities, parseCoordinates, snapBbox } from "@/lib/geo";

describe("parseCoordinates (NB-9)", () => {
  it("accepts comma and space separated pairs", () => {
    expect(parseCoordinates("18.5204, 73.8567")?.point).toEqual({ lat: 18.5204, lng: 73.8567 });
    expect(parseCoordinates("18.5204 73.8567")?.point).toEqual({ lat: 18.5204, lng: 73.8567 });
  });
  it("suggests a swap when the pair looks reversed for India (NB-2)", () => {
    const r = parseCoordinates("73.8567, 18.5204");
    expect(r?.swappedSuggestion).toEqual({ lat: 18.5204, lng: 73.8567 });
  });
  it("swaps automatically when latitude is impossible", () => {
    expect(parseCoordinates("120.5, 18.2")?.point).toEqual({ lat: 18.2, lng: 120.5 });
  });
  it("rejects text and out-of-range values", () => {
    expect(parseCoordinates("Pune")).toBeNull();
    expect(parseCoordinates("200, 200")).toBeNull();
    expect(parseCoordinates("18,52 73,85")).toBeNull();
  });
});

describe("snapBbox", () => {
  it("snaps outward to a 0.01° grid so small pans share a cache key", () => {
    expect(snapBbox({ west: 73.8512, south: 18.5101, east: 73.8689, north: 18.5299 })).toBe("73.85,18.51,73.87,18.53");
    const a = snapBbox({ west: 73.8512, south: 18.5101, east: 73.8689, north: 18.5299 });
    const b = snapBbox({ west: 73.8519, south: 18.5108, east: 73.8681, north: 18.5291 });
    expect(a).toBe(b);
  });
});

describe("isNearSeededCities", () => {
  it("knows Pune and Nashik", () => {
    expect(isNearSeededCities({ lat: 18.52, lng: 73.85 })).toBe(true);
    expect(isNearSeededCities({ lat: 20.0, lng: 73.79 })).toBe(true);
  });
  it("is false for Delhi", () => {
    expect(isNearSeededCities({ lat: 28.61, lng: 77.21 })).toBe(false);
  });
});
