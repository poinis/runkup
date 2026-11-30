import { and, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { ApiError } from "@/lib/api";
import { lineBotProfile, type LineProfile } from "@/lib/line";
import { hasOtherLoginMethod } from "./google-auth";
import { getRunnerById, type RunnerRow } from "./runners";

const { authIdentities } = schema;

export const LINE_STATE_COOKIE = "rk_line_state";
export const LINE_PENDING_COOKIE = "rk_line_pending"; // โปรไฟล์ LINE ที่ยังไม่มีบัญชี รอกรอกฟอร์มสมัคร

export async function runnerByLineUserId(userId: string): Promise<RunnerRow | undefined> {
  const rows = await db
    .select({ runnerId: authIdentities.runnerId })
    .from(authIdentities)
    .where(and(eq(authIdentities.provider, "line"), eq(authIdentities.providerId, userId)))
    .limit(1);
  return rows[0] ? getRunnerById(rows[0].runnerId) : undefined;
}

export async function lineIdentityOf(runnerId: number): Promise<{ userId: string } | undefined> {
  const rows = await db
    .select({ userId: authIdentities.providerId })
    .from(authIdentities)
    .where(and(eq(authIdentities.provider, "line"), eq(authIdentities.runnerId, runnerId)))
    .limit(1);
  return rows[0];
}

export async function hasEmailIdentity(runnerId: number): Promise<boolean> {
  const rows = await db
    .select({ id: authIdentities.id })
    .from(authIdentities)
    .where(and(eq(authIdentities.runnerId, runnerId), eq(authIdentities.provider, "email")))
    .limit(1);
  return rows.length > 0;
}

// ผูก LINE เข้ากับบัญชีที่มีอยู่ (LINE หนึ่งบัญชีผูกได้กับ Runner เดียว)
export async function linkLine(runnerId: number, profile: LineProfile): Promise<void> {
  const owner = await runnerByLineUserId(profile.userId);
  if (owner && owner.id !== runnerId) throw new ApiError(409, "line_taken", "บัญชี LINE นี้ผูกกับ Runner อื่นแล้ว");
  if (owner) return;
  await db.insert(authIdentities).values({ runnerId, provider: "line", providerId: profile.userId });
}

export async function unlinkLine(runnerId: number): Promise<void> {
  // ห้ามถอดถ้าไม่มีวิธีล็อกอินอื่น
  if (!(await hasOtherLoginMethod(runnerId, "line"))) throw new ApiError(409, "last_login_method", "ตั้งอีเมล/รหัสผ่าน หรือผูก Google ก่อนถอด LINE");
  await db.delete(authIdentities).where(and(eq(authIdentities.runnerId, runnerId), eq(authIdentities.provider, "line")));
}

// เก็บโปรไฟล์ LINE ที่ได้ตอนล็อกอิน/ผูก/สมัคร (ทับค่าเดิมเฉพาะช่องที่ได้มา)
export async function saveLineProfile(profile: LineProfile, login = true): Promise<void> {
  const [cur] = await db.select().from(authIdentities).where(and(eq(authIdentities.provider, "line"), eq(authIdentities.providerId, profile.userId))).limit(1);
  if (!cur) return;
  const next = { ...(cur.profile ?? {}), displayName: profile.displayName, pictureUrl: profile.pictureUrl ?? cur.profile?.pictureUrl ?? null };
  if (profile.email) next.email = profile.email;
  if (profile.friend != null) next.friend = profile.friend;
  await db.update(authIdentities).set({ profile: next, profileAt: new Date(), ...(login ? { lastLoginAt: new Date() } : {}) }).where(eq(authIdentities.id, cur.id));
}

// ดึงโปรไฟล์ล่าสุดผ่าน Messaging API (แอดมิน/ซิงก์) — ไม่ใช่เพื่อน = friend:false คงชื่อเดิมไว้
export async function refreshLineProfile(runnerId: number): Promise<boolean> {
  const [cur] = await db.select().from(authIdentities).where(and(eq(authIdentities.provider, "line"), eq(authIdentities.runnerId, runnerId))).limit(1);
  if (!cur) return false;
  const p = await lineBotProfile(cur.providerId);
  const next = p
    ? { ...(cur.profile ?? {}), displayName: p.displayName, pictureUrl: p.pictureUrl ?? null, statusMessage: p.statusMessage ?? null, language: p.language ?? null, friend: true }
    : { ...(cur.profile ?? {}), friend: false };
  await db.update(authIdentities).set({ profile: next, profileAt: new Date() }).where(eq(authIdentities.id, cur.id));
  return true;
}

export async function refreshAllLineProfiles(): Promise<{ total: number; friends: number }> {
  const rows = await db.select({ runnerId: authIdentities.runnerId }).from(authIdentities).where(eq(authIdentities.provider, "line"));
  let friends = 0;
  for (const r of rows) {
    await refreshLineProfile(r.runnerId);
    const [x] = await db.select({ p: authIdentities.profile }).from(authIdentities).where(and(eq(authIdentities.provider, "line"), eq(authIdentities.runnerId, r.runnerId))).limit(1);
    if (x?.p?.friend) friends++;
    await new Promise((res) => setTimeout(res, 120)); // ไม่ยิงถี่เกินเรตลิมิต LINE
  }
  return { total: rows.length, friends };
}
