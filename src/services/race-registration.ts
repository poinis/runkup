import { and, eq, inArray, lt, sql } from "drizzle-orm";
import { formatBib } from "@/lib/bib";
import { db, schema } from "@/db";
import { ApiError } from "@/lib/api";
import { isRegistrationOpen, type EventRow } from "./events";
import { listAddons, listDistances, type DistanceRow } from "./race";
import { activeRegistration, type RegistrationRow } from "./registrations";
import { getPrivate, type RunnerRow } from "./runners";
import { validateShirtChoice } from "./shirts";

const { registrations, distances, events } = schema;
const ACTIVE = ["pending_payment", "pending_review", "confirmed"];

export type RaceRegisterInput = { distanceId: number; addonIds?: number[]; shirtSize?: string | null };

// ตรวจว่า Runner กรอกฟิลด์อ่อนไหวที่ Race ต้องใช้ครบหรือยัง คืนรายการที่ขาด
export async function missingPrivateFields(event: EventRow, runnerId: number): Promise<string[]> {
  if (!event.requiredPrivateFields.length) return [];
  const p = await getPrivate(runnerId);
  const missing: string[] = [];
  for (const k of event.requiredPrivateFields) {
    if (k === "nationalId" && !p?.nationalIdEnc) missing.push(k);
    if (k === "bloodType" && !p?.bloodType) missing.push(k);
    if (k === "emergency" && !(p?.emergencyName && p?.emergencyPhone)) missing.push(k);
  }
  return missing;
}

// สมัคร Race: ล็อกแถวระยะ (FOR UPDATE) แล้วนับที่ที่ถูกถืออยู่ใน transaction เดียว → กันแย่งที่
export async function registerForRace(event: EventRow, runner: RunnerRow, input: RaceRegisterInput): Promise<RegistrationRow> {
  if (!isRegistrationOpen(event)) throw new ApiError(409, "registration_closed", "งานนี้ไม่ได้เปิดรับสมัครอยู่");
  if (await activeRegistration(event.id, runner.id)) throw new ApiError(409, "already_registered", "คุณสมัครงานนี้แล้ว");
  const missing = await missingPrivateFields(event, runner.id);
  if (missing.length) throw new ApiError(400, "private_fields_required", `งานนี้ต้องการข้อมูล: ${missing.join(", ")}`);

  const shirtSize = await validateShirtChoice(event, input.shirtSize);
  const allAddons = await listAddons(event.id);
  const chosen = (input.addonIds ?? []).map((id) => {
    const a = allAddons.find((x) => x.id === id);
    if (!a) throw new ApiError(400, "bad_request", "ตัวเลือกเสริมไม่ถูกต้อง");
    return { name: a.name, price: a.price };
  });

  try {
    return await db.transaction(async (tx) => {
      const locked = await tx.execute(sql`select * from distances where id = ${input.distanceId} and event_id = ${event.id} for update`);
      // raw SQL คืน snake_case → แปลงเป็นรูป DistanceRow
      const raw = locked.rows[0] as { id: number; label: string; distance_m: number; price: number; quota: number; bib_prefix: string | null; bib_start: number; bib_digits: number } | undefined;
      const d: Pick<DistanceRow, "id" | "label" | "distanceM" | "price" | "quota" | "bibPrefix" | "bibStart" | "bibDigits"> | null = raw
        ? { id: raw.id, label: raw.label, distanceM: raw.distance_m, price: raw.price, quota: raw.quota, bibPrefix: raw.bib_prefix, bibStart: raw.bib_start, bibDigits: raw.bib_digits }
        : null;
      if (!d) throw new ApiError(400, "bad_request", "ระยะไม่ถูกต้อง");
      const held = await tx.execute(
        sql`select count(*)::int as n from registrations where distance_id = ${d.id} and status in ('pending_payment','pending_review','confirmed')`,
      );
      const n = (held.rows[0] as { n: number }).n;
      if (n >= d.quota) throw new ApiError(409, "quota_full", `ระยะ ${d.label} เต็มแล้ว`);

      const total = d.price + chosen.reduce((s, a) => s + a.price, 0);
      const now = new Date();
      const free = total === 0;
      let bib: string | null = null;
      if (free) {
        const issued = await tx.execute(sql`select count(*)::int as n from registrations where distance_id = ${d.id} and bib_number is not null`);
        bib = formatBib(d.bibPrefix, d.bibStart + (issued.rows[0] as { n: number }).n, d.bibDigits);
      }
      const [row] = await tx
        .insert(registrations)
        .values({
          bibNumber: bib,
          eventId: event.id,
          runnerId: runner.id,
          distanceId: d.id,
          shirtSize,
          addonsSnapshot: chosen,
          totalAmount: total,
          status: free ? "confirmed" : "pending_payment",
          confirmedAt: free ? now : null,
          expiresAt: free ? null : new Date(now.getTime() + event.paymentWindowHours * 3_600_000),
        })
        .returning();
      return row;
    });
  } catch (err) {
    if ((err as { constraint?: string }).constraint === "registrations_active_uq") {
      throw new ApiError(409, "already_registered", "คุณสมัครงานนี้แล้ว");
    }
    throw err;
  }
}

// job: การสมัครที่ไม่ชำระในเวลา → expired (ปล่อยที่)
export async function expirePendingRegistrations(): Promise<number> {
  const rows = await db
    .update(registrations)
    .set({ status: "expired", updatedAt: new Date() })
    .where(and(eq(registrations.status, "pending_payment"), lt(registrations.expiresAt, new Date())))
    .returning({ id: registrations.id });
  return rows.length;
}

// สรุปที่เหลือต่อระยะ (ใช้หน้างาน/ฟอร์มสมัคร)
export async function distanceAvailability(eventId: number) {
  const ds = await listDistances(eventId);
  if (!ds.length) return [];
  const held = await db
    .select({ distanceId: registrations.distanceId, n: sql<number>`count(*)::int` })
    .from(registrations)
    .where(and(eq(registrations.eventId, eventId), inArray(registrations.status, ACTIVE)))
    .groupBy(registrations.distanceId);
  const map = new Map(held.map((h) => [h.distanceId, h.n]));
  return ds.map((d) => ({ ...d, taken: map.get(d.id) ?? 0, left: Math.max(0, d.quota - (map.get(d.id) ?? 0)) }));
}

export async function eventOf(reg: RegistrationRow): Promise<EventRow> {
  const rows = await db.select().from(events).where(eq(events.id, reg.eventId)).limit(1);
  return rows[0];
}

export async function distanceOf(reg: RegistrationRow): Promise<DistanceRow | null> {
  if (!reg.distanceId) return null;
  const rows = await db.select().from(distances).where(eq(distances.id, reg.distanceId)).limit(1);
  return rows[0] ?? null;
}
