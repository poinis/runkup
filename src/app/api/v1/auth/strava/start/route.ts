import { randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import { ApiError, handler } from "@/lib/api";
import { LIMITS, rateLimit } from "@/lib/rate-limit";
import { signValue } from "@/lib/signed-cookie";
import { stravaAuthorizeUrl, stravaConfigured } from "@/lib/strava";
import { requireRunner } from "@/services/sessions";
import { STRAVA_STATE_COOKIE } from "@/services/strava";

export const dynamic = "force-dynamic";

// GET /api/v1/auth/strava/start?next=/me/activities → redirect ไป Strava (ต้องล็อกอินก่อน: ผูกกับบัญชีปัจจุบัน)
export const GET = handler(async (req) => {
  rateLimit(req, "lineStart", LIMITS.lineStart.limit, LIMITS.lineStart.windowMs);
  if (!stravaConfigured()) throw new ApiError(503, "strava_not_configured", "ยังไม่ได้ตั้งค่า Strava");
  const runner = await requireRunner(req);
  const next = new URL(req.url).searchParams.get("next") ?? "/me/activities";
  const state = randomBytes(16).toString("base64url");
  const res = NextResponse.redirect(stravaAuthorizeUrl(state), 302);
  res.cookies.set({
    name: STRAVA_STATE_COOKIE,
    value: signValue({ state, next, runnerId: runner.id }, 600),
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 600,
  });
  return res;
});
