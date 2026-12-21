import { NextRequest, NextResponse } from "next/server";

import { SERVER_API } from "@/lib/serverApi";

export const BACKEND = SERVER_API;
export const COOKIE = "nearby_refresh";
const MAX_AGE = 7 * 24 * 3600;

export function withRefreshCookie(resp: NextResponse, refresh: string | null) {
  if (refresh) {
    resp.cookies.set(COOKIE, refresh, {
      httpOnly: true,
      sameSite: "strict",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: MAX_AGE,
    });
  } else {
    resp.cookies.set(COOKIE, "", { httpOnly: true, sameSite: "strict", path: "/", maxAge: 0 });
  }
  return resp;
}

/** Pass the visitor's address on so per-IP limits on the API see the person, not this server. */
export function clientHeaders(req: NextRequest): Record<string, string> {
  const ip = req.headers.get("x-forwarded-for") || req.headers.get("x-real-ip");
  return ip ? { "X-Forwarded-For": ip } : {};
}

export async function forward(path: string, body: unknown, headers: Record<string, string> = {}) {
  const r = await fetch(`${BACKEND}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...headers },
    body: JSON.stringify(body),
    cache: "no-store",
  });
  const data = await r.json().catch(() => null);
  return { status: r.status, data, retryAfter: r.headers.get("Retry-After") };
}
