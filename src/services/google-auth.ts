import { and, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { ApiError } from "@/lib/api";
import type { GoogleProfile } from "@/lib/google";
import { getRunnerById, type RunnerRow } from "./runners";

const { authIdentities } = schema;

export const GOOGLE_STATE_COOKIE = "rk_google_state";
export const GOOGLE_PENDING_COOKIE = "rk_google_pending"; // โปรไฟล์ Google ที่ยังไม่มีบัญชี รอกรอกฟอร์มสมัคร

export async function runnerByGoogleId(sub: string): Promise<RunnerRow | undefined> {
  const rows = await db
    .select({ runnerId: authIdentities.runnerId })
    .from(authIdentities)
    .where(and(eq(authIdentities.provider, "google"), eq(authIdentities.providerId, sub)))
    .limit(1);
  return rows[0] ? getRunnerById(rows[0].runnerId) : undefined;
}

export async function googleIdentityOf(runnerId: number): Promise<{ userId: string } | undefined> {
  const rows = await db
    .select({ userId: authIdentities.providerId })
    .from(authIdentities)
    .where(and(eq(authIdentities.provider, "google"), eq(authIdentities.runnerId, runnerId)))
    .limit(1);
  return rows[0];
}

// บัญชีที่สมัครด้วยอีเมล (มีรหัสผ่าน) ตรงกับอีเมล Google ที่ยืนยันแล้ว → ผูกให้อัตโนมัติตอนล็อกอินครั้งแรก
export async function runnerByVerifiedEmail(profile: GoogleProfile): Promise<RunnerRow | undefined> {
  if (!profile.email || !profile.emailVerified) return undefined;
  const rows = await db
    .select({ runnerId: authIdentities.runnerId })
    .from(authIdentities)
    .where(and(eq(authIdentities.provider, "email"), eq(authIdentities.providerId, profile.email)))
    .limit(1);
  return rows[0] ? getRunnerById(rows[0].runnerId) : undefined;
}

// มีวิธีล็อกอินอื่นนอกจาก provider ที่จะถอดไหม (email / line / google)
export async function hasOtherLoginMethod(runnerId: number, except: "email" | "line" | "google"): Promise<boolean> {
  const rows = await db.select({ provider: authIdentities.provider }).from(authIdentities).where(eq(authIdentities.runnerId, runnerId));
  return rows.some((r) => r.provider !== except);
}

// ผูก Google เข้ากับบัญชีที่มีอยู่ (Google หนึ่งบัญชีผูกได้กับ Runner เดียว)
export async function linkGoogle(runnerId: number, profile: GoogleProfile): Promise<void> {
  const owner = await runnerByGoogleId(profile.userId);
  if (owner && owner.id !== runnerId) throw new ApiError(409, "google_taken", "บัญชี Google นี้ผูกกับ Runner อื่นแล้ว");
  if (owner) return;
  await db.insert(authIdentities).values({ runnerId, provider: "google", providerId: profile.userId });
}

export async function unlinkGoogle(runnerId: number): Promise<void> {
  if (!(await hasOtherLoginMethod(runnerId, "google"))) throw new ApiError(409, "last_login_method", "ตั้งอีเมล/รหัสผ่าน หรือผูก LINE ก่อนถอด Google");
  await db.delete(authIdentities).where(and(eq(authIdentities.runnerId, runnerId), eq(authIdentities.provider, "google")));
}
