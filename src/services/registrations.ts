import { and, count, desc, eq, ilike, inArray, or, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { ApiError } from "@/lib/api";
import { isRegistrationOpen, toEventDto, type EventRow } from "./events";
import type { RunnerRow } from "./runners";
import { slipsByRegistration, toSlipDto } from "./slips";
import { fileUrl } from "@/lib/uploads";

const { registrations, events, runners, distances } = schema;
const { ACTIVE_REGISTRATION_STATUSES } = schema;

export type RegistrationRow = typeof registrations.$inferSelect;

export function toRegistrationDto(
  r: RegistrationRow,
  event?: EventRow,
  runner?: { handle: string; nickname: string; runnerId: string; fullName: string; avatarUrl?: string | null },
  distance?: { id: number; label: string; distanceM: number; price: number } | null,
) {
  return {
    id: r.id,
    status: r.status,
    distance: distance ?? null,
    addons: r.addonsSnapshot,
    shirtSize: r.shirtSize,
    totalAmount: r.totalAmount,
    expiresAt: r.expiresAt,
    bibNumber: r.bibNumber,
    reviewNote: r.reviewNote,
    confirmedAt: r.confirmedAt,
    checkedInAt: r.checkedInAt,
    kitReceivedAt: r.kitReceivedAt,
    createdAt: r.createdAt,
    event: event ? toEventDto(event) : undefined,
    runner: runner ?? undefined,
  };
}

export async function activeRegistration(eventId: number, runnerId: number): Promise<RegistrationRow | undefined> {
  const rows = await db
    .select()
    .from(registrations)
    .where(and(eq(registrations.eventId, eventId), eq(registrations.runnerId, runnerId), inArray(registrations.status, [...ACTIVE_REGISTRATION_STATUSES])))
    .limit(1);
  return rows[0];
}

export async function countParticipants(eventId: number): Promise<number> {
  const rows = await db
    .select({ id: registrations.id })
    .from(registrations)
    .where(and(eq(registrations.eventId, eventId), inArray(registrations.status, [...ACTIVE_REGISTRATION_STATUSES])));
  return rows.length;
}

// Virtual Run: ออก BIB ประจำงาน "V0001" เรียงตามลำดับ (ล็อกแถวงานกันเลขซ้ำ) — ใช้ตอนสมัคร และเติมให้คนที่สมัครก่อนมีระบบนี้
export async function ensureVirtualBib(event: EventRow, reg: RegistrationRow): Promise<RegistrationRow> {
  if (event.type !== "virtual" || reg.status !== "confirmed" || reg.bibNumber) return reg;
  return db.transaction(async (tx) => {
    await tx.execute(sql`select id from events where id = ${event.id} for update`);
    const [cur] = await tx.select().from(registrations).where(eq(registrations.id, reg.id));
    if (cur.bibNumber) return cur;
    const issued = await tx.execute(sql`select count(*)::int as n from registrations where event_id = ${event.id} and bib_number is not null`);
    const bib = `V${String((issued.rows[0] as { n: number }).n + 1).padStart(4, "0")}`;
    const [row] = await tx.update(registrations).set({ bibNumber: bib, updatedAt: new Date() }).where(eq(registrations.id, reg.id)).returning();
    return row;
  });
}

// สมัครงานฟรี (Meetup / Race ฟรี): confirmed ทันที — ticket 10 จะเพิ่มทาง pending_payment
export async function registerFree(event: EventRow, runner: RunnerRow): Promise<RegistrationRow> {
  if (!isRegistrationOpen(event)) throw new ApiError(409, "registration_closed", "งานนี้ไม่ได้เปิดรับสมัครอยู่");
  if (await activeRegistration(event.id, runner.id)) throw new ApiError(409, "already_registered", "คุณสมัครงานนี้แล้ว");
  try {
    const [row] = await db
      .insert(registrations)
      .values({ eventId: event.id, runnerId: runner.id, status: "confirmed", confirmedAt: new Date() })
      .returning();
    return await ensureVirtualBib(event, row);
  } catch (err) {
    if ((err as { constraint?: string }).constraint === "registrations_active_uq") {
      throw new ApiError(409, "already_registered", "คุณสมัครงานนี้แล้ว");
    }
    throw err;
  }
}

export async function getRegistration(id: number): Promise<RegistrationRow | undefined> {
  const rows = await db.select().from(registrations).where(eq(registrations.id, id)).limit(1);
  return rows[0];
}

// Runner ยกเลิกเอง: ได้เฉพาะก่อนเช็กอินและงานยังไม่เริ่ม
export async function cancelRegistration(reg: RegistrationRow, event: EventRow): Promise<RegistrationRow> {
  if (!ACTIVE_REGISTRATION_STATUSES.includes(reg.status as (typeof ACTIVE_REGISTRATION_STATUSES)[number])) {
    throw new ApiError(409, "invalid_status", "การสมัครนี้ยกเลิกไม่ได้แล้ว");
  }
  if (reg.checkedInAt) throw new ApiError(409, "invalid_status", "เช็กอินแล้ว ยกเลิกไม่ได้");
  if (event.startsAt <= new Date()) throw new ApiError(409, "invalid_status", "งานเริ่มแล้ว ยกเลิกไม่ได้");
  const [row] = await db
    .update(registrations)
    .set({ status: "cancelled", cancelledAt: new Date(), updatedAt: new Date() })
    .where(eq(registrations.id, reg.id))
    .returning();
  return row;
}

export async function listMyRegistrations(runnerId: number) {
  const rows = await db
    .select({ reg: registrations, event: events, distance: distances })
    .from(registrations)
    .innerJoin(events, eq(events.id, registrations.eventId))
    .leftJoin(distances, eq(distances.id, registrations.distanceId))
    .where(eq(registrations.runnerId, runnerId))
    .orderBy(desc(events.startsAt));
  return rows.map((r) => toRegistrationDto(r.reg, r.event, undefined, r.distance));
}

export async function markKitReceived(reg: RegistrationRow): Promise<RegistrationRow> {
  if (reg.kitReceivedAt) return reg;
  const [row] = await db.update(registrations).set({ kitReceivedAt: new Date(), updatedAt: new Date() }).where(eq(registrations.id, reg.id)).returning();
  return row;
}

// รายชื่อผู้สมัครของงาน (organizer/staff) กรองสถานะ/ค้นหา (BIB, ชื่อ, Runner ID, handle) ได้
// แอดมิน: สลิปรอตรวจจากทุกงาน เก่าสุดก่อน (แนบชื่องานไว้ให้รู้ว่าเป็นของงานไหน)
export async function listPendingSlipsAll() {
  const rows = await db
    .select({ reg: registrations, handle: runners.handle, nickname: runners.nickname, runnerId: runners.runnerId, fullName: runners.fullName, avatarPath: runners.avatarPath, distance: distances, eventTitle: events.title, eventSlug: events.slug, eventId: events.id })
    .from(registrations)
    .innerJoin(runners, eq(runners.id, registrations.runnerId))
    .innerJoin(events, eq(events.id, registrations.eventId))
    .leftJoin(distances, eq(distances.id, registrations.distanceId))
    .where(eq(registrations.status, "pending_review"))
    .orderBy(registrations.updatedAt);
  const slipMap = await slipsByRegistration(rows.map((r) => r.reg.id));
  return rows.map((r) => ({
    ...toRegistrationDto(r.reg, undefined, { handle: r.handle, nickname: r.nickname, runnerId: r.runnerId, fullName: r.fullName, avatarUrl: r.avatarPath ? fileUrl(r.avatarPath) : null }, r.distance),
    slips: (slipMap.get(r.reg.id) ?? []).map(toSlipDto),
    event: { id: r.eventId, title: r.eventTitle, slug: r.eventSlug },
  }));
}

export async function countPendingSlips(): Promise<number> {
  const [r] = await db.select({ n: count() }).from(registrations).where(eq(registrations.status, "pending_review"));
  return r?.n ?? 0;
}

export async function listEventRegistrations(eventId: number, status?: string, q?: string) {
  const conds = [eq(registrations.eventId, eventId)];
  if (status) conds.push(eq(registrations.status, status));
  if (q && q.trim()) {
    const term = `%${q.trim()}%`;
    conds.push(or(ilike(registrations.bibNumber, term), ilike(runners.fullName, term), ilike(runners.nickname, term), ilike(runners.runnerId, term), ilike(runners.handle, term))!);
  }
  const rows = await db
    .select({ reg: registrations, handle: runners.handle, nickname: runners.nickname, runnerId: runners.runnerId, fullName: runners.fullName, avatarPath: runners.avatarPath, distance: distances })
    .from(registrations)
    .innerJoin(runners, eq(runners.id, registrations.runnerId))
    .leftJoin(distances, eq(distances.id, registrations.distanceId))
    .where(and(...conds))
    .orderBy(registrations.createdAt);
  const slipMap = await slipsByRegistration(rows.map((r) => r.reg.id));
  return rows.map((r) => ({
    ...toRegistrationDto(r.reg, undefined, { handle: r.handle, nickname: r.nickname, runnerId: r.runnerId, fullName: r.fullName, avatarUrl: r.avatarPath ? fileUrl(r.avatarPath) : null }, r.distance),
    slips: (slipMap.get(r.reg.id) ?? []).map(toSlipDto),
  }));
}
