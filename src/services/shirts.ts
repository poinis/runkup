import { and, asc, eq, inArray, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { ApiError } from "@/lib/api";
import type { EventRow } from "./events";
import type { RegistrationRow } from "./registrations";

const { shirtSizes, registrations, events } = schema;
const ACTIVE = ["pending_payment", "pending_review", "confirmed"];

export type ShirtMode = "none" | "limited" | "cutoff";
export const NO_SHIRT = "none"; // ค่า shirtSize เมื่อเลือก "ไม่รับเสื้อ"

export type ShirtSizeInput = { label: string; stock: number | null };

export async function listSizes(eventId: number) {
  return db.select().from(shirtSizes).where(eq(shirtSizes.eventId, eventId)).orderBy(asc(shirtSizes.sortOrder), asc(shirtSizes.id));
}

// จำนวนที่ถูกเลือกต่อไซซ์ (เฉพาะ registration ที่ยังถือที่อยู่) — ใช้คำนวณที่เหลือ
async function takenBySize(eventId: number): Promise<Map<string, { active: number; confirmed: number; pending: number }>> {
  const rows = await db
    .select({ size: registrations.shirtSize, status: registrations.status, n: sql<number>`count(*)::int` })
    .from(registrations)
    .where(and(eq(registrations.eventId, eventId), inArray(registrations.status, ACTIVE)))
    .groupBy(registrations.shirtSize, registrations.status);
  const map = new Map<string, { active: number; confirmed: number; pending: number }>();
  for (const r of rows) {
    if (!r.size || r.size === NO_SHIRT) continue;
    const cur = map.get(r.size) ?? { active: 0, confirmed: 0, pending: 0 };
    cur.active += r.n;
    if (r.status === "confirmed") cur.confirmed += r.n;
    else cur.pending += r.n;
    map.set(r.size, cur);
  }
  return map;
}

// สรุปเสื้อ: โหมด วันตัดยอด และต่อไซซ์ (stock/taken/left); หลัง cutoff stock ใหม่ที่ผู้จัดกรอกคือ "ของที่สั่งเผื่อ" → left = stock - ที่เลือกหลัง cutoff
export async function shirtsSummary(event: EventRow) {
  const sizes = await listSizes(event.id);
  const taken = await takenBySize(event.id);
  const afterCutoff = event.shirtMode === "cutoff" && event.shirtCutoffAt != null && event.shirtCutoffAt <= new Date();
  let postCutoffTaken = new Map<string, number>();
  if (afterCutoff) {
    const rows = await db
      .select({ size: registrations.shirtSize, n: sql<number>`count(*)::int` })
      .from(registrations)
      .where(and(eq(registrations.eventId, event.id), inArray(registrations.status, ACTIVE), sql`${registrations.createdAt} >= ${event.shirtCutoffAt}`))
      .groupBy(registrations.shirtSize);
    postCutoffTaken = new Map(rows.filter((r) => r.size).map((r) => [r.size as string, r.n]));
  }
  return {
    mode: event.shirtMode as ShirtMode,
    cutoffAt: event.shirtCutoffAt,
    afterCutoff,
    sizes: sizes.map((s) => {
      const t = taken.get(s.label) ?? { active: 0, confirmed: 0, pending: 0 };
      const used = afterCutoff ? (postCutoffTaken.get(s.label) ?? 0) : t.active;
      const left = s.stock === null ? null : Math.max(0, s.stock - used);
      return { label: s.label, stock: s.stock, taken: t.active, left };
    }),
    summary: sizes.map((s) => {
      const t = taken.get(s.label) ?? { active: 0, confirmed: 0, pending: 0 };
      return { label: s.label, confirmed: t.confirmed, pending: t.pending };
    }),
  };
}

// ผู้จัดตั้งค่าเสื้อ (แทนที่ทั้งชุด; ไซซ์ที่ถูกเลือกแล้วยังอยู่ใน registration เดิม)
export async function setShirts(event: EventRow, input: { mode: ShirtMode; cutoffAt?: Date | null; sizes: ShirtSizeInput[] }) {
  if (input.mode === "cutoff" && !input.cutoffAt) throw new ApiError(400, "bad_request", "โหมดตัดยอดต้องระบุวันตัดยอด");
  const seen = new Set<string>();
  for (const s of input.sizes) {
    const k = s.label.trim().toUpperCase();
    if (seen.has(k)) throw new ApiError(400, "bad_request", `ไซซ์ซ้ำ: ${s.label}`);
    seen.add(k);
  }
  if (input.mode !== "none" && input.sizes.length === 0) throw new ApiError(400, "bad_request", "ต้องมีไซซ์อย่างน้อย 1 ไซซ์");
  return db.transaction(async (tx) => {
    await tx
      .update(events)
      .set({ shirtMode: input.mode, shirtCutoffAt: input.mode === "cutoff" ? (input.cutoffAt ?? null) : null, updatedAt: new Date() })
      .where(eq(events.id, event.id));
    await tx.delete(shirtSizes).where(eq(shirtSizes.eventId, event.id));
    if (input.mode !== "none" && input.sizes.length) {
      await tx.insert(shirtSizes).values(input.sizes.map((s, i) => ({ eventId: event.id, label: s.label.trim().toUpperCase(), stock: s.stock, sortOrder: i })));
    }
  });
}

// ตรวจไซซ์ตอนสมัคร/เปลี่ยน: คืนค่า shirtSize ที่จะบันทึก (null เมื่อโหมด none)
export async function validateShirtChoice(event: EventRow, choice: string | null | undefined): Promise<string | null> {
  if (event.shirtMode === "none") return null;
  if (!choice) throw new ApiError(400, "shirt_size_required", "กรุณาเลือกไซซ์เสื้อ");
  if (choice === NO_SHIRT) return NO_SHIRT;
  const label = choice.trim().toUpperCase();
  const summary = await shirtsSummary(event);
  const size = summary.sizes.find((s) => s.label === label);
  if (!size) throw new ApiError(400, "bad_request", "ไซซ์ไม่ถูกต้อง");
  const enforce = event.shirtMode === "limited" || summary.afterCutoff;
  if (enforce && size.left !== null && size.left <= 0) throw new ApiError(409, "shirt_out_of_stock", `ไซซ์ ${label} หมดแล้ว เลือกไซซ์อื่นหรือไม่รับเสื้อ`);
  return label;
}

// Runner เปลี่ยนไซซ์: ได้จนถึงวันตัดยอด (โหมด cutoff) หรือเมื่อยังมีสต็อก (โหมด limited)
export async function changeShirt(event: EventRow, reg: RegistrationRow, choice: string): Promise<RegistrationRow> {
  if (event.shirtMode === "none") throw new ApiError(400, "bad_request", "งานนี้ไม่มีเสื้อ");
  if (!ACTIVE.includes(reg.status)) throw new ApiError(409, "invalid_status", "การสมัครนี้เปลี่ยนไซซ์ไม่ได้");
  if (event.shirtMode === "cutoff" && event.shirtCutoffAt && event.shirtCutoffAt <= new Date()) {
    throw new ApiError(409, "shirt_locked", "เลยวันตัดยอดสั่งเสื้อแล้ว เปลี่ยนไซซ์ไม่ได้");
  }
  const size = await validateShirtChoice(event, choice);
  const [row] = await db.update(registrations).set({ shirtSize: size, updatedAt: new Date() }).where(eq(registrations.id, reg.id)).returning();
  return row;
}
