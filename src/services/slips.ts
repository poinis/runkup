import { and, desc, eq, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { ApiError } from "@/lib/api";
import { formatBib } from "@/lib/bib";
import { fileUrl, saveImage } from "@/lib/uploads";
import type { RegistrationRow } from "./registrations";
import type { RunnerRow } from "./runners";

const { paymentSlips, registrations } = schema;

export type SlipRow = typeof paymentSlips.$inferSelect;
export const toSlipDto = (s: SlipRow) => ({ id: s.id, url: fileUrl(s.filePath), status: s.status, note: s.note, uploadedAt: s.uploadedAt, reviewedAt: s.reviewedAt });

export async function listSlips(registrationId: number): Promise<SlipRow[]> {
  return db.select().from(paymentSlips).where(eq(paymentSlips.registrationId, registrationId)).orderBy(desc(paymentSlips.id));
}

export async function slipsByRegistration(ids: number[]): Promise<Map<number, SlipRow[]>> {
  const map = new Map<number, SlipRow[]>();
  if (!ids.length) return map;
  const rows = await db
    .select()
    .from(paymentSlips)
    .where(sql`${paymentSlips.registrationId} in ${ids}`)
    .orderBy(desc(paymentSlips.id));
  for (const r of rows) map.set(r.registrationId, [...(map.get(r.registrationId) ?? []), r]);
  return map;
}

// Runner แนบสลิป: ได้เมื่อ pending_payment หรือ rejected (แนบใหม่) → pending_review
export async function uploadSlip(reg: RegistrationRow, file: File): Promise<RegistrationRow> {
  if (!["pending_payment", "rejected"].includes(reg.status)) throw new ApiError(409, "invalid_status", "สถานะนี้แนบสลิปไม่ได้");
  if (reg.status === "pending_payment" && reg.expiresAt && reg.expiresAt < new Date()) {
    throw new ApiError(409, "expired", "หมดเวลาชำระเงินแล้ว");
  }
  const rel = await saveImage(file, `slips/${reg.id}`);
  return db.transaction(async (tx) => {
    await tx.insert(paymentSlips).values({ registrationId: reg.id, filePath: rel });
    const [row] = await tx
      .update(registrations)
      .set({ status: "pending_review", reviewNote: null, updatedAt: new Date() })
      .where(eq(registrations.id, reg.id))
      .returning();
    return row;
  });
}

// ออก BIB ถัดไปของระยะ: prefix + (bibStart + จำนวนที่ออกแล้ว) เติม 0 ตาม bib_digits; ล็อกแถวระยะกันซ้ำ
async function nextBib(tx: Parameters<Parameters<typeof db.transaction>[0]>[0], reg: RegistrationRow): Promise<string | null> {
  if (!reg.distanceId) return null;
  const locked = await tx.execute(sql`select id, bib_prefix, bib_start, bib_digits from distances where id = ${reg.distanceId} for update`);
  const d = locked.rows[0] as { id: number; bib_prefix: string | null; bib_start: number; bib_digits: number } | undefined;
  if (!d) return null;
  const issued = await tx.execute(sql`select count(*)::int as n from registrations where distance_id = ${d.id} and bib_number is not null`);
  const n = (issued.rows[0] as { n: number }).n;
  const num = d.bib_start + n;
  return formatBib(d.bib_prefix, num, d.bib_digits);
}

// ผู้จัด/ทีมงานตรวจสลิป
export async function reviewSlip(reg: RegistrationRow, reviewer: RunnerRow, outcome: "confirm" | "reject", note?: string): Promise<RegistrationRow> {
  if (reg.status !== "pending_review") throw new ApiError(409, "invalid_status", "การสมัครนี้ไม่ได้รอตรวจสลิป");
  if (outcome === "reject" && !note) throw new ApiError(400, "bad_request", "ต้องระบุเหตุผลที่ไม่ผ่าน");
  return db.transaction(async (tx) => {
    const [latest] = await tx.select().from(paymentSlips).where(eq(paymentSlips.registrationId, reg.id)).orderBy(desc(paymentSlips.id)).limit(1);
    if (latest) {
      await tx
        .update(paymentSlips)
        .set({ status: outcome === "confirm" ? "accepted" : "rejected", reviewedBy: reviewer.id, reviewedAt: new Date(), note: note ?? null })
        .where(eq(paymentSlips.id, latest.id));
    }
    const now = new Date();
    if (outcome === "confirm") {
      const bib = reg.bibNumber ?? (await nextBib(tx, reg));
      const [row] = await tx
        .update(registrations)
        .set({ status: "confirmed", confirmedAt: now, bibNumber: bib, reviewNote: note ?? null, expiresAt: null, updatedAt: now })
        .where(eq(registrations.id, reg.id))
        .returning();
      return row;
    }
    const [row] = await tx
      .update(registrations)
      .set({ status: "rejected", reviewNote: note ?? null, updatedAt: now })
      .where(eq(registrations.id, reg.id))
      .returning();
    return row;
  });
}

// ใช้โดย ticket 05 free registrations ที่ confirmed ทันทีแต่ยังไม่มี BIB (Race ฟรี) → ออก BIB ให้
export async function ensureBib(reg: RegistrationRow): Promise<RegistrationRow> {
  if (reg.bibNumber || !reg.distanceId) return reg;
  return db.transaction(async (tx) => {
    const bib = await nextBib(tx, reg);
    const [row] = await tx.update(registrations).set({ bibNumber: bib, updatedAt: new Date() }).where(and(eq(registrations.id, reg.id), eq(registrations.status, "confirmed"))).returning();
    return row ?? reg;
  });
}

export function canSeeSlip(reg: RegistrationRow, viewer: RunnerRow | undefined, role: string | null): boolean {
  return Boolean(viewer && (viewer.id === reg.runnerId || role || viewer.isAdmin));
}
