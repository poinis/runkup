import { and, eq, isNull, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { ApiError } from "@/lib/api";
import { decryptField, encryptField, hashPassword, verifyPassword } from "@/lib/crypto";
import { deleteFile, fileUrl, saveImage } from "@/lib/uploads";
import type { GoogleProfile } from "@/lib/google";
import type { LineProfile } from "@/lib/line";

const { runners, runnerPrivate, authIdentities } = schema;

export type RunnerRow = typeof runners.$inferSelect;

// รูปที่ส่งออก API สำหรับเจ้าของบัญชี
export function toRunnerDto(r: RunnerRow) {
  return {
    runnerId: r.runnerId,
    handle: r.handle,
    avatarUrl: r.avatarPath ? fileUrl(r.avatarPath) : null,
    fullName: r.fullName,
    nickname: r.nickname,
    birthDate: r.birthDate,
    gender: r.gender,
    phone: r.phone,
    province: r.province,
    profileHidden: r.profileHidden,
    notifyEmail: r.notifyEmail,
    notifySocialLine: r.notifySocialLine,
    isAdmin: r.isAdmin,
    suspendedAt: r.suspendedAt,
    createdAt: r.createdAt,
  };
}

// รูปสาธารณะ: ไม่มีเบอร์/วันเกิด/ข้อมูลอ่อนไหว
export function toPublicRunnerDto(r: RunnerRow) {
  return {
    runnerId: r.runnerId,
    handle: r.handle,
    avatarUrl: r.avatarPath ? fileUrl(r.avatarPath) : null,
    nickname: r.nickname,
    fullName: r.fullName,
    province: r.province,
    createdAt: r.createdAt,
  };
}

export type PrivateInput = {
  nationalId?: string | null;
  bloodType?: string | null;
  emergencyName?: string | null;
  emergencyPhone?: string | null;
  defaultShirtSize?: string | null;
};

export function toPrivateDto(p: typeof runnerPrivate.$inferSelect | undefined) {
  if (!p) return { nationalId: null, bloodType: null, emergencyName: null, emergencyPhone: null, defaultShirtSize: null };
  return {
    nationalId: p.nationalIdEnc ? decryptField(p.nationalIdEnc) : null,
    bloodType: p.bloodType,
    emergencyName: p.emergencyName,
    emergencyPhone: p.emergencyPhone,
    defaultShirtSize: p.defaultShirtSize,
  };
}

async function handleTaken(handle: string, exceptRunnerId?: number): Promise<boolean> {
  const rows = await db
    .select({ id: runners.id })
    .from(runners)
    .where(sql`lower(${runners.handle}) = ${handle.toLowerCase()}`)
    .limit(1);
  return rows.length > 0 && rows[0].id !== exceptRunnerId;
}

export type RegisterInput = {
  email?: string;
  password?: string;
  line?: LineProfile;
  google?: GoogleProfile;
  handle: string;
  fullName: string;
  nickname: string;
  birthDate: string;
  gender: string;
  phone: string;
  province: string;
};

// สมัคร: สร้าง Runner + identity (email และ/หรือ line/google) ใน transaction เดียว
export async function registerRunner(input: RegisterInput): Promise<RunnerRow> {
  if (!input.email && !input.line && !input.google) throw new ApiError(400, "bad_request", "ต้องมีวิธีล็อกอินอย่างน้อยหนึ่งแบบ");
  if (input.email) {
    const existing = await db
      .select({ id: authIdentities.id })
      .from(authIdentities)
      .where(and(eq(authIdentities.provider, "email"), eq(authIdentities.providerId, input.email)))
      .limit(1);
    if (existing.length) throw new ApiError(409, "email_taken", "อีเมลนี้ถูกใช้แล้ว");
  }
  if (input.line) {
    const existing = await db
      .select({ id: authIdentities.id })
      .from(authIdentities)
      .where(and(eq(authIdentities.provider, "line"), eq(authIdentities.providerId, input.line.userId)))
      .limit(1);
    if (existing.length) throw new ApiError(409, "line_taken", "บัญชี LINE นี้มี Runner อยู่แล้ว");
  }
  if (input.google) {
    const existing = await db
      .select({ id: authIdentities.id })
      .from(authIdentities)
      .where(and(eq(authIdentities.provider, "google"), eq(authIdentities.providerId, input.google.userId)))
      .limit(1);
    if (existing.length) throw new ApiError(409, "google_taken", "บัญชี Google นี้มี Runner อยู่แล้ว");
  }
  if (await handleTaken(input.handle)) throw new ApiError(409, "handle_taken", "Handle นี้ถูกใช้แล้ว");

  const passwordHash = input.password ? await hashPassword(input.password) : null;
  try {
    return await db.transaction(async (tx) => {
      const [runner] = await tx
        .insert(runners)
        .values({
          handle: input.handle,
          fullName: input.fullName,
          nickname: input.nickname,
          birthDate: input.birthDate,
          gender: input.gender,
          phone: input.phone,
          province: input.province,
          consentAt: new Date(),
        })
        .returning();
      if (input.email) {
        await tx.insert(authIdentities).values({ runnerId: runner.id, provider: "email", providerId: input.email, passwordHash });
      }
      if (input.line) {
        await tx.insert(authIdentities).values({ runnerId: runner.id, provider: "line", providerId: input.line.userId });
      }
      if (input.google) {
        await tx.insert(authIdentities).values({ runnerId: runner.id, provider: "google", providerId: input.google.userId });
      }
      return runner;
    });
  } catch (err) {
    // สมัครพร้อมกัน: unique index เป็นด่านสุดท้าย แปลงเป็น 409 ให้ client อ่านได้
    const constraint = (err as { constraint?: string }).constraint;
    if (constraint === "runners_handle_lower_uq") throw new ApiError(409, "handle_taken", "Handle นี้ถูกใช้แล้ว");
    if (constraint === "auth_identities_provider_uq") throw new ApiError(409, "email_taken", "อีเมล, LINE หรือ Google นี้ถูกใช้แล้ว");
    throw err;
  }
}

export async function loginWithEmail(email: string, password: string): Promise<RunnerRow> {
  const rows = await db
    .select({ identity: authIdentities, runner: runners })
    .from(authIdentities)
    .innerJoin(runners, eq(runners.id, authIdentities.runnerId))
    .where(and(eq(authIdentities.provider, "email"), eq(authIdentities.providerId, email), isNull(runners.deletedAt)))
    .limit(1);
  const row = rows[0];
  const okPassword = row?.identity.passwordHash ? await verifyPassword(password, row.identity.passwordHash) : false;
  if (!row || !okPassword) throw new ApiError(401, "invalid_credentials", "อีเมลหรือรหัสผ่านไม่ถูกต้อง");
  if (row.runner.suspendedAt) throw new ApiError(403, "account_suspended", "บัญชีนี้ถูกระงับ");
  return row.runner;
}

export async function getRunnerById(id: number): Promise<RunnerRow | undefined> {
  const rows = await db.select().from(runners).where(and(eq(runners.id, id), isNull(runners.deletedAt))).limit(1);
  return rows[0];
}

export async function getRunnerByRunnerId(runnerId: string): Promise<RunnerRow | undefined> {
  const rows = await db.select().from(runners).where(eq(runners.runnerId, runnerId.toUpperCase())).limit(1);
  return rows[0];
}

export async function getRunnerByHandle(handle: string): Promise<RunnerRow | undefined> {
  const rows = await db
    .select()
    .from(runners)
    .where(and(sql`lower(${runners.handle}) = ${handle.toLowerCase()}`, isNull(runners.deletedAt)))
    .limit(1);
  return rows[0];
}

export type UpdateRunnerInput = Partial<Pick<RunnerRow, "handle" | "fullName" | "nickname" | "birthDate" | "gender" | "phone" | "province" | "profileHidden" | "notifyEmail" | "notifySocialLine">>;

export async function updateRunner(id: number, patch: UpdateRunnerInput): Promise<RunnerRow> {
  if (patch.handle !== undefined && (await handleTaken(patch.handle, id))) {
    throw new ApiError(409, "handle_taken", "Handle นี้ถูกใช้แล้ว");
  }
  const [row] = await db
    .update(runners)
    .set({ ...patch, updatedAt: new Date() })
    .where(eq(runners.id, id))
    .returning();
  return row;
}

// รูปโปรไฟล์: เก็บไฟล์ใหม่ก่อน ลบไฟล์เก่าหลัง DB อัปเดต
export async function setAvatar(runner: RunnerRow, file: File): Promise<RunnerRow> {
  const rel = await saveImage(file, `avatars/${runner.id}`);
  const [row] = await db.update(runners).set({ avatarPath: rel, updatedAt: new Date() }).where(eq(runners.id, runner.id)).returning();
  if (runner.avatarPath && runner.avatarPath !== rel) await deleteFile(runner.avatarPath);
  return row;
}

export async function removeAvatar(runner: RunnerRow): Promise<RunnerRow> {
  const [row] = await db.update(runners).set({ avatarPath: null, updatedAt: new Date() }).where(eq(runners.id, runner.id)).returning();
  if (runner.avatarPath) await deleteFile(runner.avatarPath);
  return row;
}

export async function getPrivate(runnerId: number) {
  const rows = await db.select().from(runnerPrivate).where(eq(runnerPrivate.runnerId, runnerId)).limit(1);
  return rows[0];
}

export async function upsertPrivate(runnerId: number, input: PrivateInput) {
  const values: Partial<typeof runnerPrivate.$inferInsert> = { updatedAt: new Date() };
  if (input.nationalId !== undefined) values.nationalIdEnc = input.nationalId ? encryptField(input.nationalId) : null;
  if (input.bloodType !== undefined) values.bloodType = input.bloodType;
  if (input.emergencyName !== undefined) values.emergencyName = input.emergencyName;
  if (input.emergencyPhone !== undefined) values.emergencyPhone = input.emergencyPhone;
  if (input.defaultShirtSize !== undefined) values.defaultShirtSize = input.defaultShirtSize;
  const [row] = await db
    .insert(runnerPrivate)
    .values({ runnerId, ...values })
    .onConflictDoUpdate({ target: runnerPrivate.runnerId, set: values })
    .returning();
  return row;
}
