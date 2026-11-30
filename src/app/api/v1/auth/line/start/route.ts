import { randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import { ApiError, handler } from "@/lib/api";
import { LIMITS, rateLimit } from "@/lib/rate-limit";

import { lineAuthorizeUrl, lineConfigured } from "@/lib/line";
import { signValue } from "@/lib/signed-cookie";
import { LINE_STATE_COOKIE } from "@/services/line-auth";

export const dynamic = "force-dynamic";

// GET /api/v1/auth/line/start?mode=login|link&next=/me → redirect ไป LINE
export const GET = handler(async (req) => {
  rateLimit(req, "lineStart", LIMITS.lineStart.limit, LIMITS.lineStart.windowMs);
  if (!lineConfigured()) throw new ApiError(503, "line_not_configured", "ยังไม่ได้ตั้งค่า LINE Login");
  const url = new URL(req.url);
  const mode = url.searchParams.get("mode") === "link" ? "link" : "login";
  const next = url.searchParams.get("next") ?? "/me";
  const state = randomBytes(16).toString("base64url");
  const nonce = randomBytes(16).toString("base64url");
  const res = NextResponse.redirect(lineAuthorizeUrl(state, nonce), 302);
  res.cookies.set({
    name: LINE_STATE_COOKIE,
    value: signValue({ state, nonce, mode, next }, 600),
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 600,
  });
  return res;
});
