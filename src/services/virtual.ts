import { and, desc, eq, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { ApiError } from "@/lib/api";
import { fileUrl, saveImage } from "@/lib/uploads";
import type { EventRow } from "./events";
import type { RegistrationRow } from "./registrations";
import type { RunnerRow } from "./runners";

const { virtualSubmissions, registrations, runningRecords, events, runners } = schema;

export type SubmissionRow = typeof virtualSubmissions.$inferSelect;
export const toSubmissionDto = (s: SubmissionRow) => ({
  id: s.id,
  registrationId: s.registrationId,
  photoUrl: fileUrl(s.photoPath),
  distanceM: s.distanceM,
  durationSec: s.durationSec,
  note: s.note,
  status: s.status,
  reviewNote: s.reviewNote,
  createdAt: s.createdAt,
  reviewedAt: s.reviewedAt,
});

// ช่วงส่งหลักฐาน = startsAt..endsAt ของงาน
export function inSubmissionWindow(event: EventRow, now = new Date()): boolean {
  return event.startsAt <= now && (!event.endsAt || now <= event.endsAt);
}

export async function listSubmissions(registrationId: number): Promise<SubmissionRow[]> {
  return db.select().from(virtualSubmissions).where(eq(virtualSubmissions.registrationId, registrationId)).orderBy(desc(virtualSubmissions.id));
}

export async function createSubmission(event: EventRow, reg: RegistrationRow, input: { file: File; distanceM: number; durationSec?: number | null; note?: string | null }) {
  if (event.type !== "virtual") throw new ApiError(400, "bad_request", "งานนี้ไม่ใช่ Virtual Run");
  if (reg.status !== "confirmed") throw new ApiError(409, "invalid_status", "การสมัครยังไม่ยืนยัน");
  if (!inSubmissionWindow(event)) throw new ApiError(409, "submission_window_closed", "อยู่นอกช่วงเวลาส่งหลักฐาน");
  const existing = await listSubmissions(reg.id);
  if (!event.virtualCumulative) {
    // แบบระยะเดียว: ส่งได้ครั้งเดียว เว้นแต่ถูกปฏิเสธ
    if (existing.some((s) => s.status === "pending")) throw new ApiError(409, "already_submitted", "มีหลักฐานรอตรวจอยู่แล้ว");
    if (existing.some((s) => s.status === "approved")) throw new ApiError(409, "already_submitted", "หลักฐานได้รับการอนุมัติแล้ว");
  }
  const rel = await saveImage(input.file, `virtual/${reg.id}`);
  const [row] = await db
    .insert(virtualSubmissions)
    .values({ registrationId: reg.id, photoPath: rel, distanceM: input.distanceM, durationSec: input.durationSec ?? null, note: input.note ?? null })
    .returning();
  return row;
}

// ผู้จัดตรวจ: อนุมัติแล้วถ้าสะสมถึงเป้า (หรือแบบระยะเดียวผ่าน) → สร้าง Verified Record ครั้งเดียวต่อ registration
export async function reviewSubmission(sub: SubmissionRow, reviewer: RunnerRow, outcome: "approve" | "reject", note?: string) {
  if (sub.status !== "pending") throw new ApiError(409, "invalid_status", "หลักฐานนี้ตรวจแล้ว");
  if (outcome === "reject" && !note) throw new ApiError(400, "bad_request", "ต้องระบุเหตุผลที่ไม่ผ่าน");
  const now = new Date();
  const [updated] = await db
    .update(virtualSubmissions)
    .set({ status: outcome === "approve" ? "approved" : "rejected", reviewNote: note ?? null, reviewedBy: reviewer.id, reviewedAt: now })
    .where(eq(virtualSubmissions.id, sub.id))
    .returning();
  if (outcome === "reject") return { submission: updated, recordCreated: false };

  const [reg] = await db.select().from(registrations).where(eq(registrations.id, sub.registrationId)).limit(1);
  const [event] = await db.select().from(events).where(eq(events.id, reg.eventId)).limit(1);
  const approved = await db
    .select({ d: sql<number>`coalesce(sum(distance_m),0)::int`, t: sql<number>`coalesce(sum(duration_sec),0)::int` })
    .from(virtualSubmissions)
    .where(and(eq(virtualSubmissions.registrationId, reg.id), eq(virtualSubmissions.status, "approved")));
  const totalM = approved[0]?.d ?? 0;
  const totalSec = approved[0]?.t ?? 0;
  const target = event.virtualTargetM ?? 0;
  const reached = event.virtualCumulative ? totalM >= target : sub.distanceM >= target;
  if (!reached) return { submission: updated, recordCreated: false };

  const existing = await db.select({ id: runningRecords.id }).from(runningRecords).where(eq(runningRecords.registrationId, reg.id)).limit(1);
  if (existing[0]) return { submission: updated, recordCreated: false };
  await db.transaction(async (tx) => {
    await tx.update(registrations).set({ checkedInAt: now, updatedAt: now }).where(eq(registrations.id, reg.id));
    await tx.insert(runningRecords).values({
      runnerId: reg.runnerId,
      source: "virtual_submission",
      eventId: event.id,
      registrationId: reg.id,
      eventTitle: event.title,
      eventType: event.type,
      date: new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Bangkok" }).format(now),
      distanceM: event.virtualCumulative ? totalM : sub.distanceM,
      finishTimeSec: event.virtualCumulative ? totalSec || null : sub.durationSec,
      verified: true,
    });
  });
  return { submission: updated, recordCreated: true };
}

export async function listEventSubmissions(eventId: number, status?: string) {
  const conds = [eq(registrations.eventId, eventId)];
  if (status) conds.push(eq(virtualSubmissions.status, status));
  const rows = await db
    .select({ sub: virtualSubmissions, handle: runners.handle, nickname: runners.nickname, runnerId: runners.runnerId })
    .from(virtualSubmissions)
    .innerJoin(registrations, eq(registrations.id, virtualSubmissions.registrationId))
    .innerJoin(runners, eq(runners.id, registrations.runnerId))
    .where(and(...conds))
    .orderBy(desc(virtualSubmissions.id));
  return rows.map((r) => ({ ...toSubmissionDto(r.sub), runner: { handle: r.handle, nickname: r.nickname, runnerId: r.runnerId } }));
}

export async function getSubmission(id: number) {
  const rows = await db
    .select({ sub: virtualSubmissions, reg: registrations })
    .from(virtualSubmissions)
    .innerJoin(registrations, eq(registrations.id, virtualSubmissions.registrationId))
    .where(eq(virtualSubmissions.id, id))
    .limit(1);
  return rows[0];
}
