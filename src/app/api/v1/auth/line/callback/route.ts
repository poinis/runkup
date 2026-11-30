import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { handler } from "@/lib/api";
import { lineExchangeCode, type LineProfile } from "@/lib/line";
import { readSigned, signValue } from "@/lib/signed-cookie";
import { LINE_PENDING_COOKIE, LINE_STATE_COOKIE, linkLine, runnerByLineUserId, saveLineProfile } from "@/services/line-auth";
import { createSession, runnerFromToken, SESSION_COOKIE, sessionCookieOptions } from "@/services/sessions";

export const dynamic = "force-dynamic";

type StateCookie = { state: string; nonce: string; mode: "login" | "link"; next: string };

function appUrl(path: string): string {
  return new URL(path, process.env.APP_URL ?? "http://localhost:3140").toString();
}

// GET /api/v1/auth/line/callback?code&state — LINE ส่งผู้ใช้กลับมาที่นี่
export const GET = handler(async (req) => {
  const url = new URL(req.url);
  const store = await cookies();
  const saved = readSigned<StateCookie>(store.get(LINE_STATE_COOKIE)?.value);
  const state = url.searchParams.get("state");
  const fail = (code: string) => {
    const res = NextResponse.redirect(appUrl(`/login?error=${code}`), 302);
    res.cookies.set({ name: LINE_STATE_COOKIE, value: "", path: "/", maxAge: 0 });
    return res;
  };

  if (!saved || !state || saved.state !== state) return fail("line_state");
  if (url.searchParams.get("error")) return fail("line_denied");

  let profile: LineProfile;
  try {
    const code = url.searchParams.get("mock") ? (url.searchParams.get("code") ?? "") : (url.searchParams.get("code") ?? "");
    profile = await lineExchangeCode(code, saved.nonce);
  } catch (err) {
    console.error("line callback", err);
    return fail("line_failed");
  }

  // โหมดผูกกับบัญชีที่ล็อกอินอยู่
  if (saved.mode === "link") {
    const current = await runnerFromToken(store.get(SESSION_COOKIE)?.value);
    if (!current) return fail("unauthorized");
    try {
      await linkLine(current.id, profile);
      await saveLineProfile(profile, false);
    } catch {
      return fail("line_taken");
    }
    const res = NextResponse.redirect(appUrl(saved.next || "/me"), 302);
    res.cookies.set({ name: LINE_STATE_COOKIE, value: "", path: "/", maxAge: 0 });
    return res;
  }

  // ล็อกอิน: มีบัญชีแล้ว → session; ยังไม่มี → เก็บโปรไฟล์ไว้ใน cookie แล้วไปกรอกฟอร์มสมัคร
  const existing = await runnerByLineUserId(profile.userId);
  if (existing) {
    await saveLineProfile(profile).catch(() => {});
    const { token, expiresAt } = await createSession(existing.id);
    const res = NextResponse.redirect(appUrl(saved.next || "/me"), 302);
    res.cookies.set({ ...sessionCookieOptions(expiresAt), value: token });
    res.cookies.set({ name: LINE_STATE_COOKIE, value: "", path: "/", maxAge: 0 });
    return res;
  }
  const res = NextResponse.redirect(appUrl("/register?via=line"), 302);
  res.cookies.set({
    name: LINE_PENDING_COOKIE,
    value: signValue(profile, 1800),
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 1800,
  });
  res.cookies.set({ name: LINE_STATE_COOKIE, value: "", path: "/", maxAge: 0 });
  return res;
});
