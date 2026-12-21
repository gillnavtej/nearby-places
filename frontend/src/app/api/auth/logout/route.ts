import { NextRequest, NextResponse } from "next/server";
import { COOKIE, forward, withRefreshCookie } from "../_shared";

export async function POST(req: NextRequest) {
  const refresh = req.cookies.get(COOKIE)?.value;
  const auth = req.headers.get("authorization");
  if (refresh && auth) {
    await forward("/auth/logout/", { refresh }, { Authorization: auth }).catch(() => null);
  }
  return withRefreshCookie(new NextResponse(null, { status: 204 }), null);
}
