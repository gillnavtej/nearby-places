import { API_URL, REQUEST_TIMEOUT_MS } from "./config";
import type { ApiErrorBody } from "./types";
import { useUI } from "@/store/ui";

export class ApiError extends Error {
  status: number;
  code: string;
  fields?: Record<string, string[]>;
  details?: Record<string, unknown>;
  requestId?: string;
  retryAfter?: number;
  constructor(status: number, body: Partial<ApiErrorBody> | null, retryAfter?: number) {
    super(body?.error?.message || (status === 0 ? "Couldn't reach the server." : `Request failed (${status}).`));
    this.status = status;
    this.code = body?.error?.code || (status === 0 ? "network_error" : "error");
    this.fields = body?.error?.fields;
    this.details = body?.error?.details;
    this.requestId = body?.request_id;
    this.retryAfter = retryAfter;
  }
}

export type Options = Omit<RequestInit, "signal"> & { token?: string | null; signal?: AbortSignal; raw?: boolean };

/**
 * One fetch wrapper for the whole app: 10 s timeout, error envelope parsing, and it feeds the
 * performance panel (timing, X-Cache) and rate-limit state (X-RateLimit-*, Retry-After).
 */
export async function apiFetch<T = unknown>(path: string, opts: Options = {}): Promise<T> {
  const url = path.startsWith("http") ? path : `${API_URL}${path}`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(new DOMException("timeout", "TimeoutError")), REQUEST_TIMEOUT_MS);
  const onAbort = () => controller.abort(opts.signal?.reason);
  opts.signal?.addEventListener("abort", onAbort);
  const headers = new Headers(opts.headers);
  if (opts.token) headers.set("Authorization", `Bearer ${opts.token}`);
  if (opts.body && !(opts.body instanceof FormData) && !headers.has("Content-Type")) headers.set("Content-Type", "application/json");
  const started = performance.now();
  let resp: Response;
  try {
    resp = await fetch(url, { ...opts, headers, signal: controller.signal });
  } catch (err) {
    if (opts.signal?.aborted) throw err;
    if (typeof window !== "undefined") useUI.getState().setWaking(true);
    throw new ApiError(0, null);
  } finally {
    clearTimeout(timer);
    opts.signal?.removeEventListener("abort", onAbort);
  }
  const ms = Math.round(performance.now() - started);
  if (typeof window !== "undefined") {
    const ui = useUI.getState();
    const short = url.replace(API_URL, "").split("?")[0];
    ui.logPerf({ path: `${(opts.method || "GET").toUpperCase()} ${short}`, ms, cache: resp.headers.get("X-Cache"), status: resp.status });
    const limit = resp.headers.get("X-RateLimit-Limit");
    if (limit && /nearby|geocode/.test(short)) {
      ui.setRate({
        limit: Number(limit),
        remaining: Number(resp.headers.get("X-RateLimit-Remaining") ?? limit),
        reset: Number(resp.headers.get("X-RateLimit-Reset") ?? 60),
        scope: "search",
      });
    }
  }
  if (resp.status === 204) return undefined as T;
  if (opts.raw) {
    if (!resp.ok) throw new ApiError(resp.status, null);
    return resp as unknown as T;
  }
  let body: unknown = null;
  try {
    body = await resp.json();
  } catch {
    body = null;
  }
  // Our API always answers errors with a JSON envelope. A 5xx without one came from a proxy in front of it
  // (Vercel, Render, Next.js): the API isn't answering yet, e.g. a free-tier instance waking up.
  const hasEnvelope = typeof body === "object" && body !== null && "error" in body;
  const upstreamDown = resp.status >= 500 && !hasEnvelope;
  if (typeof window !== "undefined") useUI.getState().setWaking(upstreamDown);
  if (upstreamDown) throw new ApiError(503, null);
  if (!resp.ok) {
    const retryAfter = Number(resp.headers.get("Retry-After")) || (resp.status === 429 ? 30 : undefined); // RL-4
    if (resp.status === 429 && typeof window !== "undefined" && retryAfter && !path.includes("/auth/") && !path.includes("/admin/")) {
      useUI.getState().block(retryAfter);
    }
    throw new ApiError(resp.status, body as ApiErrorBody, retryAfter);
  }
  return body as T;
}

export const qs = (params: Record<string, string | number | undefined | null>) => {
  const p = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => {
    if (v !== undefined && v !== null && v !== "") p.set(k, String(v));
  });
  const s = p.toString();
  return s ? `?${s}` : "";
};

/** Statuses that mean "the API isn't up yet": no answer, or the host's proxy saying the app is starting. */
export const WAKING_STATUSES = new Set([0, 502, 503, 504]);

/**
 * React Query retry policy (H2): never retry 4xx; retry other errors twice. A sleeping free-tier API can
 * take about a minute to wake, so "not up yet" errors keep retrying for ~70 s while a banner explains.
 */
export function shouldRetry(failureCount: number, error: unknown) {
  if (error instanceof ApiError && error.status >= 400 && error.status < 500) return false;
  if (error instanceof ApiError && WAKING_STATUSES.has(error.status)) return failureCount < 6;
  return failureCount < 2;
}
const DELAYS = [1000, 3000, 5000, 10_000, 15_000, 20_000];
export const retryDelay = (attempt: number) => DELAYS[Math.min(attempt, DELAYS.length - 1)];
