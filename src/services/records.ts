import { and, desc, eq, inArray } from "drizzle-orm";
import { db, schema } from "@/db";
import { ApiError } from "@/lib/api";
import type { EventRow } from "./events";
import type { RegistrationRow } from "./registrations";

const { runningRecords, registrations, distances } = schema;

export type RecordRow = typeof runningRecords.$inferSelect;

export function toRecordDto(r: RecordRow) {
  return {
    id: r.id,
    source: r.source,
    eventId: r.eventId,
    eventTitle: r.eventTitle,
    eventType: r.eventType,
    date: r.date,
    distanceM: r.distanceM,
    finishTimeSec: r.finishTimeSec,
    rank: r.rank,
    verified: r.verified,
    note: r.note,
    photoPaths: r.photoPaths,
    createdAt: r.createdAt,
  };
}

// วันที่ของงานในเวลาไทย (YYYY-MM-DD)
function thaiDate(d: Date): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Bangkok", year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
}

// ระยะของงาน (ticket 07 จะใช้ Route × รอบ ถ้ามี)
export function eventDistanceM(event: EventRow): number {
  return event.distanceM ?? 0;
}

// ระยะของ registration: Race ใช้ระยะที่สมัคร (distances.distance_m), อื่นๆ ใช้ระยะงาน
async function registrationDistanceM(reg: RegistrationRow, event: EventRow): Promise<number> {
  if (reg.distanceId) {
    const rows = await db.select({ d: distances.distanceM }).from(distances).where(eq(distances.id, reg.distanceId)).limit(1);
    if (rows[0]) return rows[0].d;
  }
  return eventDistanceM(event);
}

// สร้าง Verified Record จาก registration ที่เข้าร่วมจริง — idempotent ต่อ registration
export async function ensureVerifiedRecord(reg: RegistrationRow, event: EventRow, source: "registration" | "meetup_checkin"): Promise<RecordRow> {
  const existing = await db.select().from(runningRecords).where(eq(runningRecords.registrationId, reg.id)).limit(1);
  if (existing[0]) return existing[0];
  try {
    const [row] = await db
      .insert(runningRecords)
      .values({
        runnerId: reg.runnerId,
        source,
        eventId: event.id,
        registrationId: reg.id,
        eventTitle: event.title,
        eventType: event.type,
        date: thaiDate(event.startsAt),
        distanceM: await registrationDistanceM(reg, event),
        verified: true,
      })
      .returning();
    return row;
  } catch (err) {
    if ((err as { constraint?: string }).constraint === "running_records_registration_uq") {
      const again = await db.select().from(runningRecords).where(eq(runningRecords.registrationId, reg.id)).limit(1);
      return again[0];
    }
    throw err;
  }
}

// organizer/staff ติ๊กชื่อ: ตั้ง checkedInAt + สร้าง record ให้ทุก registration ที่ confirmed ของงานนี้
export async function markAttendance(event: EventRow, registrationIds: number[]): Promise<{ checkedIn: number; skipped: number }> {
  const ids = [...new Set(registrationIds)];
  if (ids.length === 0) return { checkedIn: 0, skipped: 0 };
  const regs = await db
    .select()
    .from(registrations)
    .where(and(eq(registrations.eventId, event.id), inArray(registrations.id, ids), eq(registrations.status, "confirmed")));
  let checkedIn = 0;
  for (const reg of regs) {
    if (!reg.checkedInAt) {
      await db.update(registrations).set({ checkedInAt: new Date(), updatedAt: new Date() }).where(eq(registrations.id, reg.id));
    }
    await ensureVerifiedRecord(reg, event, event.type === "meetup" ? "meetup_checkin" : "registration");
    checkedIn++;
  }
  return { checkedIn, skipped: ids.length - checkedIn };
}

// ช่วงเวลาที่เช็กอินเองได้: 2 ชม.ก่อนเริ่ม ถึง endsAt หรือ 6 ชม.หลังเริ่ม
export function checkinWindow(event: EventRow): { from: Date; to: Date } {
  const from = new Date(event.startsAt.getTime() - 2 * 3_600_000);
  const to = event.endsAt ?? new Date(event.startsAt.getTime() + 6 * 3_600_000);
  return { from, to };
}

export const SELF_CHECKIN_RADIUS_M = 300;

export function distanceMeters(aLat: number, aLng: number, bLat: number, bLng: number): number {
  const R = 6_371_000;
  const toRad = (x: number) => (x * Math.PI) / 180;
  const dLat = toRad(bLat - aLat);
  const dLng = toRad(bLng - aLng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(aLat)) * Math.cos(toRad(bLat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

// Runner เช็กอินเองด้วย GPS ที่จุดนัด
export async function selfCheckin(event: EventRow, reg: RegistrationRow | undefined, lat: number, lng: number): Promise<RecordRow> {
  if (!reg || reg.status !== "confirmed") throw new ApiError(409, "not_registered", "คุณยังไม่ได้สมัครงานนี้");
  if (reg.checkedInAt) throw new ApiError(409, "already_checked_in", "เช็กอินแล้ว");
  const { from, to } = checkinWindow(event);
  const now = new Date();
  if (now < from || now > to) throw new ApiError(409, "checkin_window_closed", "เช็กอินได้ตั้งแต่ 2 ชั่วโมงก่อนเริ่มงาน");
  if (event.lat == null || event.lng == null) throw new ApiError(409, "no_location", "งานนี้ไม่มีพิกัดจุดนัด ให้ผู้จัดเช็กชื่อแทน");
  const d = distanceMeters(lat, lng, event.lat, event.lng);
  if (d > SELF_CHECKIN_RADIUS_M) throw new ApiError(409, "too_far", `คุณอยู่ห่างจุดนัด ${Math.round(d)} ม. ต้องอยู่ภายใน ${SELF_CHECKIN_RADIUS_M} ม.`);
  await db.update(registrations).set({ checkedInAt: now, updatedAt: now }).where(eq(registrations.id, reg.id));
  return ensureVerifiedRecord(reg, event, event.type === "meetup" ? "meetup_checkin" : "registration");
}

export async function listRecords(runnerId: number): Promise<RecordRow[]> {
  return db.select().from(runningRecords).where(eq(runningRecords.runnerId, runnerId)).orderBy(desc(runningRecords.date), desc(runningRecords.id));
}

// สถิติรวม: นับงาน ระยะสะสม และ PB ต่อระยะมาตรฐาน (จาก verified records ที่มีเวลา)
export function computeStats(records: RecordRow[]) {
  const verified = records.filter((r) => r.verified);
  const pbs: Record<string, number> = {};
  const buckets: { label: string; min: number; max: number }[] = [
    { label: "5K", min: 4_800, max: 5_300 },
    { label: "10K", min: 9_700, max: 10_600 },
    { label: "HM", min: 20_800, max: 21_500 },
    { label: "FM", min: 41_800, max: 42_600 },
  ];
  for (const r of verified) {
    if (!r.finishTimeSec) continue;
    const b = buckets.find((x) => r.distanceM >= x.min && r.distanceM <= x.max);
    if (b && (pbs[b.label] === undefined || r.finishTimeSec < pbs[b.label])) pbs[b.label] = r.finishTimeSec;
  }
  return {
    eventCount: records.length,
    verifiedCount: verified.length,
    totalDistanceM: records.reduce((s, r) => s + r.distanceM, 0),
    verifiedDistanceM: verified.reduce((s, r) => s + r.distanceM, 0),
    pbs,
  };
}
