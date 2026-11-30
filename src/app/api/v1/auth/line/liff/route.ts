import { z } from "zod";
import { handler, ok } from "@/lib/api";
import { lineVerifyIdToken } from "@/lib/line";
import { LIMITS, rateLimit } from "@/lib/rate-limit";
import { signValue } from "@/lib/signed-cookie";
import { parseBody } from "@/lib/validation";
import { LINE_PENDING_COOKIE, runnerByLineUserId, saveLineProfile } from "@/services/line-auth";
import { createSession, sessionCookieOptions } from "@/services/sessions";

export const dynamic = "force-dynamic";

// POST /api/v1/auth/line/liff { idToken } — ล็อกอินจากในแอป LINE (LIFF): ตรวจ id_token กับ LINE แล้วออก session
// ยังไม่มีบัญชี → เก็บโปรไฟล์ไว้ใน cookie แล้วให้ไปหน้าสมัคร (เหมือน callback ปกติ)
export const POST = handler(async (req) => {
  rateLimit(req, "login", LIMITS.login.limit, LIMITS.login.windowMs);
  const { idToken } = await parseBody(req, z.object({ idToken: z.string().min(5).max(4000) }));
  const profile = await lineVerifyIdToken(idToken);
  const existing = await runnerByLineUserId(profile.userId);
  if (existing && !existing.suspendedAt) {
    await saveLineProfile(profile).catch(() => {});
    const { token, expiresAt } = await createSession(existing.id);
    const res = ok({ loggedIn: true, next: "/me" });
    res.cookies.set({ ...sessionCookieOptions(expiresAt), value: token });
    return res;
  }
  const res = ok({ loggedIn: false, next: "/register?via=line" });
  res.cookies.set({
    name: LINE_PENDING_COOKIE,
    value: signValue(profile, 1800),
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 1800,
  });
  return res;
});
