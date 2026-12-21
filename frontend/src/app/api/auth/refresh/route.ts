import { NextRequest, NextResponse } from "next/server";
import { clientHeaders, COOKIE, forward, withRefreshCookie } from "../_shared";

export async function POST(req: NextRequest) {
  const refresh = req.cookies.get(COOKIE)?.value;
  if (!refresh) return NextResponse.json({ error: { code: "session_expired", message: "Please sign in." } }, { status: 401 });
  try {
    const { status, data } = await forward("/auth/refresh/", { refresh }, clientHeaders(req));
    if (status !== 200) return withRefreshCookie(NextResponse.json(data, { status: 401 }), null);
    return withRefreshCookie(NextResponse.json({ access: data.access }), data.refresh ?? refresh);
  } catch {
    return NextResponse.json({ error: { code: "network_error", message: "Couldn't reach the server." } }, { status: 502 });
  }
}
