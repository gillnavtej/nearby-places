import { NextRequest, NextResponse } from "next/server";
import { clientHeaders, forward, isHttps, withRefreshCookie } from "../_shared";

/** Proxies login so the refresh token lives only in an httpOnly cookie, never in JS. */
export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({}));
  try {
    const { status, data, retryAfter } = await forward("/auth/login/", body, clientHeaders(req));
    if (status !== 200) {
      const resp = NextResponse.json(data ?? { error: { code: "error", message: "Sign-in failed." } }, { status });
      if (retryAfter) resp.headers.set("Retry-After", retryAfter);
      return resp;
    }
    return withRefreshCookie(NextResponse.json({ access: data.access, user: data.user }), data.refresh, isHttps(req));
  } catch {
    return NextResponse.json({ error: { code: "network_error", message: "Couldn't reach the server." } }, { status: 502 });
  }
}

// Allow time for a sleeping free-tier API to wake up (Vercel Hobby allows up to 60 s).
export const maxDuration = 60;
