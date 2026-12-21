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

// Allow time for a sleeping free-tier API to wake up (Vercel Hobby allows up to 60 s).
export const maxDuration = 60;
