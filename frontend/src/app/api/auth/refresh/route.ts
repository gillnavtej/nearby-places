import { createHash } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { clientHeaders, COOKIE, forward, isHttps, withRefreshCookie } from "../_shared";

/**
 * Refresh tokens are single-use (rotated and blacklisted on the API). Two refreshes that leave the browser
 * at nearly the same time — a quick reload, two tabs, parallel requests — would otherwise send the same old
 * token twice, and the loser would sign the admin out. So:
 *  - simultaneous requests with the same token share one call to Django, and
 *  - for 30 seconds after a rotation, the old token gets the same new tokens back (a grace window).
 * Only a hash of the token is kept, in this server's memory.
 */
type Result = { status: number; data: { access?: string; refresh?: string; [k: string]: unknown } | null };
const GRACE_MS = 30_000;
const inflight = new Map<string, Promise<Result>>();
const recent = new Map<string, { result: Result; at: number }>();

const keyOf = (token: string) => createHash("sha256").update(token).digest("hex");

function rotate(token: string, headers: Record<string, string>): Promise<Result> {
  const key = keyOf(token);
  const cached = recent.get(key);
  if (cached && Date.now() - cached.at < GRACE_MS) return Promise.resolve(cached.result);
  const pending = inflight.get(key);
  if (pending) return pending;
  const p = forward("/auth/refresh/", { refresh: token }, headers)
    .then(({ status, data }) => {
      const result = { status, data };
      if (status === 200) recent.set(key, { result, at: Date.now() });
      return result;
    })
    .finally(() => {
      inflight.delete(key);
      const now = Date.now();
      for (const [k, v] of recent) if (now - v.at > GRACE_MS) recent.delete(k);
    });
  inflight.set(key, p);
  return p;
}

export async function POST(req: NextRequest) {
  const refresh = req.cookies.get(COOKIE)?.value;
  if (!refresh) return NextResponse.json({ error: { code: "session_expired", message: "Please sign in." } }, { status: 401 });
  try {
    const { status, data } = await rotate(refresh, clientHeaders(req));
    if (status !== 200 || !data?.access) return withRefreshCookie(NextResponse.json(data, { status: 401 }), null);
    return withRefreshCookie(NextResponse.json({ access: data.access }), data.refresh ?? refresh, isHttps(req));
  } catch {
    return NextResponse.json({ error: { code: "network_error", message: "Couldn't reach the server." } }, { status: 502 });
  }
}

// Allow time for a sleeping free-tier API to wake up (Vercel Hobby allows up to 60 s).
export const maxDuration = 60;
