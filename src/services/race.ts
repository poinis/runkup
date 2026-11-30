import { asc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { ApiError } from "@/lib/api";
import { BIB_DIGITS_DEFAULT } from "@/lib/bib";
import type { EventRow } from "./events";

const { distances, addons, events } = schema;

export type DistanceRow = typeof distances.$inferSelect;
export type AddonRow = typeof addons.$inferSelect;

export const toDistanceDto = (d: DistanceRow) => ({
  id: d.id,
  label: d.label,
  distanceM: d.distanceM,
  price: d.price,
  quota: d.quota,
  bibPrefix: d.bibPrefix,
  bibStart: d.bibStart,
  bibDigits: d.bibDigits,
});
export const toAddonDto = (a: AddonRow) => ({ id: a.id, name: a.name, price: a.price });

export async function listDistances(eventId: number): Promise<DistanceRow[]> {
  return db.select().from(distances).where(eq(distances.eventId, eventId)).orderBy(asc(distances.sortOrder), asc(distances.id));
}
export async function listAddons(eventId: number): Promise<AddonRow[]> {
  return db.select().from(addons).where(eq(addons.eventId, eventId)).orderBy(asc(addons.sortOrder), asc(addons.id));
}

export type DistanceInput = { label: string; distanceM: number; price: number; quota: number; bibPrefix?: string | null; bibStart?: number; bibDigits?: number };
export type AddonInput = { name: string; price: number };

// แทนที่ชุดระยะทั้งหมด (ก่อนมีผู้สมัคร; ticket 10 จะล็อกการลบระยะที่มีคนสมัครแล้ว) แล้วคำนวณ requiresPayment
export async function replaceDistances(event: EventRow, input: DistanceInput[]): Promise<DistanceRow[]> {
  const labels = new Set<string>();
  for (const d of input) {
    const key = d.label.trim().toLowerCase();
    if (labels.has(key)) throw new ApiError(400, "bad_request", `ชื่อระยะซ้ำ: ${d.label}`);
    labels.add(key);
  }
  return db.transaction(async (tx) => {
    await tx.delete(distances).where(eq(distances.eventId, event.id));
    const rows = input.length
      ? await tx
          .insert(distances)
          .values(input.map((d, i) => ({ eventId: event.id, ...d, bibPrefix: d.bibPrefix ?? null, bibStart: d.bibStart ?? 1, bibDigits: d.bibDigits ?? BIB_DIGITS_DEFAULT, sortOrder: i })))
          .returning()
      : [];
    const requiresPayment = rows.some((d) => d.price > 0);
    await tx.update(events).set({ requiresPayment, updatedAt: new Date() }).where(eq(events.id, event.id));
    return rows;
  });
}

export async function replaceAddons(event: EventRow, input: AddonInput[]): Promise<AddonRow[]> {
  return db.transaction(async (tx) => {
    await tx.delete(addons).where(eq(addons.eventId, event.id));
    return input.length ? tx.insert(addons).values(input.map((a, i) => ({ eventId: event.id, ...a, sortOrder: i }))).returning() : [];
  });
}

export function organizerDetailsComplete(e: EventRow): boolean {
  return Boolean(e.orgName && e.bankName && e.bankAccount && e.bankAccountName && e.contactPhone);
}

// เงื่อนไขก่อนเผยแพร่ Race: ต้องมีระยะ; ถ้าเก็บเงินต้องมีข้อมูลผู้จัดครบ
export async function assertRacePublishable(event: EventRow): Promise<void> {
  const ds = await listDistances(event.id);
  if (ds.length === 0) throw new ApiError(400, "distances_required", "ต้องตั้งระยะอย่างน้อย 1 ระยะก่อนเผยแพร่");
  if (ds.some((d) => d.price > 0) && !organizerDetailsComplete(event)) {
    throw new ApiError(400, "organizer_details_required", "กรอกข้อมูลผู้จัดและบัญชีธนาคารให้ครบก่อนเผยแพร่งานเก็บเงิน");
  }
}
