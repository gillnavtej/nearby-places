import { describe, expect, it } from "vitest";
import { ApiError, qs, retryDelay, shouldRetry } from "@/lib/api";

describe("qs", () => {
  it("drops empty values and encodes the rest", () => {
    expect(qs({ lat: 18.5, lng: 73.8, category: "", q: undefined, cursor: null })).toBe("?lat=18.5&lng=73.8");
    expect(qs({ q: "cash machine" })).toBe("?q=cash+machine");
    expect(qs({})).toBe("");
  });
});

describe("ApiError", () => {
  it("reads the error envelope", () => {
    const e = new ApiError(400, { error: { code: "invalid_parameter", message: "Bad radius", fields: { radius_km: ["x"] } }, request_id: "r1" });
    expect(e.message).toBe("Bad radius");
    expect(e.code).toBe("invalid_parameter");
    expect(e.fields).toEqual({ radius_km: ["x"] });
    expect(e.requestId).toBe("r1");
  });
  it("describes network failures", () => {
    const e = new ApiError(0, null);
    expect(e.code).toBe("network_error");
    expect(e.message).toMatch(/reach the server/);
  });
});

describe("retry policy (H2)", () => {
  it("never retries client errors", () => {
    expect(shouldRetry(0, new ApiError(404, null))).toBe(false);
    expect(shouldRetry(0, new ApiError(429, null))).toBe(false);
  });
  it("retries server and network errors twice", () => {
    expect(shouldRetry(0, new ApiError(503, null))).toBe(true);
    expect(shouldRetry(1, new ApiError(0, null))).toBe(true);
    expect(shouldRetry(2, new ApiError(500, null))).toBe(false);
  });
  it("keeps retrying for about a minute while a sleeping API wakes up", () => {
    for (const status of [0, 502, 503, 504]) {
      expect(shouldRetry(5, new ApiError(status, null))).toBe(true);
      expect(shouldRetry(6, new ApiError(status, null))).toBe(false);
    }
    const total = [0, 1, 2, 3, 4, 5].reduce((sum, a) => sum + retryDelay(a), 0);
    expect(total).toBeGreaterThanOrEqual(50_000);
  });
  it("backs off", () => {
    expect(retryDelay(0)).toBe(1000);
    expect(retryDelay(1)).toBe(3000);
    expect(retryDelay(99)).toBe(20_000);
  });
});
