import { and, asc, eq, ilike, inArray, isNull, or, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { ApiError } from "@/lib/api";
import { fileUrl } from "@/lib/uploads";
import { ensurePool } from "./ops-pool";
import { volunteerStats } from "./ops-volunteer";

const { runners, opsVolunteerPool } = schema;

// อาสาทั้งระบบ: เฉพาะคนที่ยินยอมเอง (opt-in) ให้ทีมอาสาบน RunKup เห็นโปรไฟล์อาสาเพื่อชวนไปช่วยงาน
// เปลี่ยนข้อความยินยอมเมื่อไร → ขึ้นเวอร์ชันใหม่ คนที่ยินยอมเวอร์ชันเก่าจะหายจากรายชื่อจนกว่าจะยินยอมใหม่
export const DIRECTORY_CONSENT_VERSION = "2026-11-03";
export const DIRECTORY_CONSENT_TEXT =
  "ให้ทีมอาสาบน RunKup เห็นโปรไฟล์อาสาของฉัน ได้แก่ ชื่อ-นามสกุล ชื่อเล่น จังหวัด รูปโปรไฟล์ เบอร์โทร และสถิติการช่วยงาน (จำนวนงานที่มาช่วย มาตรงเวลา ยกเลิกกระชั้น ไม่มา) เพื่อติดต่อชวนไปช่วยงานวิ่ง ไม่รวมบัญชีธนาคาร ค่าตอบแทน และคะแนนที่ผู้จัดให้ ยกเลิกได้ทุกเมื่อ ทีมที่เพิ่มฉันเข้าคลังไปแล้วยังเห็นข้อมูลเดิม";

export async function directoryConsent(runnerId: number) {
  const [r] = await db.select({ at: runners.volunteerDirectoryAt, v: runners.volunteerDirectoryVersion }).from(runners).where(eq(runners.id, runnerId)).limit(1);
  const current = Boolean(r?.at && r.v === DIRECTORY_CONSENT_VERSION);
  return { on: current, at: current ? r!.at : null, outdated: Boolean(r?.at && r.v !== DIRECTORY_CONSENT_VERSION), version: DIRECTORY_CONSENT_VERSION, text: DIRECTORY_CONSENT_TEXT };
}

export async function setDirectoryConsent(runnerId: number, on: boolean) {
  await db
    .update(runners)
    .set(on ? { volunteerDirectoryAt: new Date(), volunteerDirectoryVersion: DIRECTORY_CONSENT_VERSION } : { volunteerDirectoryAt: null, volunteerDirectoryVersion: null })
    .where(eq(runners.id, runnerId));
  return directoryConsent(runnerId);
}

const PAGE = 30;
const listed = and(
  sql`${runners.volunteerDirectoryAt} is not null`,
  eq(runners.volunteerDirectoryVersion, DIRECTORY_CONSENT_VERSION),
  isNull(runners.deletedAt),
  isNull(runners.suspendedAt),
);

// รายชื่อสำหรับทีม (ต้องเป็นทีมงานของทีม — ตรวจที่ route) · ค้นชื่อ/ชื่อเล่น/@handle · กรองจังหวัด
export async function listDirectory(teamId: number, opts: { q?: string; province?: string; page?: number }) {
  const q = opts.q?.trim().replace(/^@/, "");
  const where = and(
    listed,
    q ? or(ilike(runners.fullName, `%${q}%`), ilike(runners.nickname, `%${q}%`), ilike(runners.handle, `%${q}%`)) : undefined,
    opts.province ? eq(runners.province, opts.province) : undefined,
  );
  const page = Math.max(0, opts.page ?? 0);
  const [rows, [{ n }], provinces] = await Promise.all([
    db
      .select({ id: runners.id, handle: runners.handle, fullName: runners.fullName, nickname: runners.nickname, province: runners.province, phone: runners.phone, avatarPath: runners.avatarPath })
      .from(runners)
      .where(where)
      .orderBy(asc(runners.fullName))
      .limit(PAGE)
      .offset(page * PAGE),
    db.select({ n: sql<number>`count(*)::int` }).from(runners).where(where),
    db.selectDistinct({ p: runners.province }).from(runners).where(listed).orderBy(asc(runners.province)),
  ]);
  const pool = rows.length
    ? await db.select({ runnerId: opsVolunteerPool.runnerId, status: opsVolunteerPool.status }).from(opsVolunteerPool).where(and(eq(opsVolunteerPool.teamId, teamId), inArray(opsVolunteerPool.runnerId, rows.map((r) => r.id))))
    : [];
  const stats = await Promise.all(rows.map((r) => volunteerStats(r.id)));
  return {
    total: n,
    page,
    pageSize: PAGE,
    provinces: provinces.map((p) => p.p).filter(Boolean),
    people: rows.map((r, i) => ({
      runnerId: r.id,
      handle: r.handle,
      name: r.fullName,
      nickname: r.nickname,
      province: r.province,
      phone: r.phone,
      avatarUrl: r.avatarPath ? fileUrl(r.avatarPath) : null,
      stats: stats[i],
      inPool: pool.find((p) => p.runnerId === r.id)?.status ?? null,
    })),
  };
}

// ทีมเพิ่มอาสาจากรายชื่อเข้าคลังทีม (รับเลย) — ต้องยังยินยอมอยู่
export async function addDirectoryToPool(teamId: number, runnerId: number) {
  const [r] = await db.select({ id: runners.id }).from(runners).where(and(eq(runners.id, runnerId), listed)).limit(1);
  if (!r) throw new ApiError(404, "not_found", "ไม่พบอาสาคนนี้ในรายชื่อ (อาจยกเลิกการแสดงโปรไฟล์แล้ว)");
  await ensurePool({ teamId }, runnerId, true, "organizer");
}
