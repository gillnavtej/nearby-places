import { NextRequest, NextResponse } from "next/server";
import { clientHeaders, forward, isHttps, withRefreshCookie } from "../_shared";

/** Changing the password signs out every other session; this one gets a fresh refresh cookie. */
export async function POST(req: NextRequest) {
  const auth = req.headers.get("authorization");
  if (!auth) return NextResponse.json({ error: { code: "not_authenticated", message: "Please sign in again." } }, { status: 401 });
  const body = await req.json().catch(() => ({}));
  try {
    const { status, data, retryAfter } = await forward("/auth/change-password/", body, { ...clientHeaders(req), Authorization: auth });
    if (status !== 200) {
      const resp = NextResponse.json(data ?? { error: { code: "error", message: "Couldn't change the password." } }, { status });
      if (retryAfter) resp.headers.set("Retry-After", retryAfter);
      return resp;
    }
    return withRefreshCookie(NextResponse.json({ access: data.access, user: data.user }), data.refresh, isHttps(req));
  } catch {
    return NextResponse.json({ error: { code: "network_error", message: "Couldn't reach the server." } }, { status: 502 });
  }
}

export const maxDuration = 60;
