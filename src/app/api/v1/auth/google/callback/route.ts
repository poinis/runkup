import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { handler } from "@/lib/api";
import { googleExchangeCode, type GoogleProfile } from "@/lib/google";
import { readSigned, signValue } from "@/lib/signed-cookie";
import { GOOGLE_PENDING_COOKIE, GOOGLE_STATE_COOKIE, linkGoogle, runnerByGoogleId, runnerByVerifiedEmail } from "@/services/google-auth";
import { createSession, runnerFromToken, SESSION_COOKIE, sessionCookieOptions } from "@/services/sessions";

export const dynamic = "force-dynamic";

type StateCookie = { state: string; nonce: string; mode: "login" | "link"; next: string };

function appUrl(path: string): string {
  return new URL(path, process.env.APP_URL ?? "http://localhost:3140").toString();
}

// GET /api/v1/auth/google/callback?code&state — Google ส่งผู้ใช้กลับมาที่นี่
export const GET = handler(async (req) => {
  const url = new URL(req.url);
  const store = await cookies();
  const saved = readSigned<StateCookie>(store.get(GOOGLE_STATE_COOKIE)?.value);
  const state = url.searchParams.get("state");
  const clearState = (res: NextResponse) => {
    res.cookies.set({ name: GOOGLE_STATE_COOKIE, value: "", path: "/", maxAge: 0 });
    return res;
  };
  const fail = (code: string) => clearState(NextResponse.redirect(appUrl(`/login?error=${code}`), 302));

  if (!saved || !state || saved.state !== state) return fail("google_state");
  if (url.searchParams.get("error")) return fail("google_denied");

  let profile: GoogleProfile;
  try {
    profile = await googleExchangeCode(url.searchParams.get("code") ?? "", saved.nonce);
  } catch (err) {
    console.error("google callback", err);
    return fail("google_failed");
  }

  // โหมดผูกกับบัญชีที่ล็อกอินอยู่
  if (saved.mode === "link") {
    const current = await runnerFromToken(store.get(SESSION_COOKIE)?.value);
    if (!current) return fail("unauthorized");
    try {
      await linkGoogle(current.id, profile);
    } catch {
      return fail("google_taken");
    }
    return clearState(NextResponse.redirect(appUrl(saved.next || "/me"), 302));
  }

  // ล็อกอิน: มีบัญชี Google แล้ว → session
  //          อีเมล Google (ยืนยันแล้ว) ตรงกับบัญชีอีเมลเดิม → ผูกให้แล้วล็อกอิน
  //          ยังไม่มี → เก็บโปรไฟล์ใน cookie แล้วไปกรอกฟอร์มสมัคร
  let existing = await runnerByGoogleId(profile.userId);
  if (!existing) {
    const byEmail = await runnerByVerifiedEmail(profile);
    if (byEmail) {
      await linkGoogle(byEmail.id, profile);
      existing = byEmail;
    }
  }
  if (existing) {
    if (existing.suspendedAt) return fail("account_suspended");
    const { token, expiresAt } = await createSession(existing.id);
    const res = NextResponse.redirect(appUrl(saved.next || "/me"), 302);
    res.cookies.set({ ...sessionCookieOptions(expiresAt), value: token });
    return clearState(res);
  }
  const res = NextResponse.redirect(appUrl("/register?via=google"), 302);
  res.cookies.set({
    name: GOOGLE_PENDING_COOKIE,
    value: signValue(profile, 1800),
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 1800,
  });
  return clearState(res);
});
