import { and, eq, gt, isNull } from "drizzle-orm";
import { db, schema } from "@/db";
import { ApiError } from "@/lib/api";
import { hashPassword, hashToken, newSessionToken } from "@/lib/crypto";
import { emailConfigured, lineMessagingConfigured, sendEmail, sendLinePush } from "@/lib/messaging";
import { lineIdentityOf } from "./line-auth";
import { getRunnerById } from "./runners";

const { authIdentities, passwordResets, sessions } = schema;

const RESET_TTL_MS = 60 * 60 * 1000;

function appUrl(path: string): string {
  return new URL(path, process.env.APP_URL ?? "http://localhost:3140").toString();
}

// ขอรีเซ็ต: ไม่บอกว่ามีอีเมลนี้ไหม (กันเดาบัญชี) ส่งลิงก์ทางอีเมล + LINE (ถ้าผูกไว้) หมดอายุ 1 ชม.
// คืน token เฉพาะโหมด NOTIFY_MOCK (ใช้ใน test)
export async function requestPasswordReset(email: string): Promise<{ debugToken?: string; channels: string[] }> {
  const rows = await db
    .select({ runnerId: authIdentities.runnerId })
    .from(authIdentities)
    .where(and(eq(authIdentities.provider, "email"), eq(authIdentities.providerId, email)))
    .limit(1);
  if (!rows[0]) return { channels: [] };
  const runner = await getRunnerById(rows[0].runnerId);
  if (!runner || runner.suspendedAt) return { channels: [] };

  const { token, tokenHash } = newSessionToken();
  await db.insert(passwordResets).values({ runnerId: runner.id, tokenHash, expiresAt: new Date(Date.now() + RESET_TTL_MS) });
  const link = appUrl(`/reset?token=${token}`);
  const text = `สวัสดี ${runner.nickname}\n\nมีคำขอตั้งรหัสผ่านใหม่สำหรับ RunKup (${runner.runnerId})\nกดลิงก์นี้ภายใน 1 ชั่วโมง:\n${link}\n\nถ้าไม่ได้ขอเอง ไม่ต้องทำอะไร รหัสผ่านเดิมยังใช้ได้`;

  const channels: string[] = [];
  if (emailConfigured()) {
    const r = await sendEmail(email, "ตั้งรหัสผ่านใหม่ RunKup", text);
    if (r.ok) channels.push("email");
    else console.error("password reset email", r.error);
  }
  const line = await lineIdentityOf(runner.id);
  if (line && lineMessagingConfigured()) {
    const r = await sendLinePush(line.userId, text);
    if (r.ok) channels.push("line");
  }
  return { channels, debugToken: process.env.NOTIFY_MOCK === "1" ? token : undefined };
}

// ตั้งรหัสใหม่ด้วย token: ใช้ได้ครั้งเดียว แล้วล้าง session ทุกเครื่อง
export async function resetPassword(token: string, password: string): Promise<void> {
  const rows = await db
    .select()
    .from(passwordResets)
    .where(and(eq(passwordResets.tokenHash, hashToken(token)), isNull(passwordResets.usedAt), gt(passwordResets.expiresAt, new Date())))
    .limit(1);
  const pr = rows[0];
  if (!pr) throw new ApiError(400, "reset_invalid", "ลิงก์ไม่ถูกต้องหรือหมดอายุแล้ว ขอใหม่อีกครั้ง");
  const passwordHash = await hashPassword(password);
  await db.transaction(async (tx) => {
    await tx.update(authIdentities).set({ passwordHash }).where(and(eq(authIdentities.runnerId, pr.runnerId), eq(authIdentities.provider, "email")));
    await tx.update(passwordResets).set({ usedAt: new Date() }).where(eq(passwordResets.id, pr.id));
    await tx.delete(sessions).where(eq(sessions.runnerId, pr.runnerId));
  });
}
