import { asc, count, desc, eq, ilike, or } from "drizzle-orm";
import { db, schema } from "@/db";
import { ApiError } from "@/lib/api";
import { toEventDto, type EventRow } from "./events";
import type { RunnerRow } from "./runners";

const { events, runners, adminActions } = schema;
import { toRunnerDto } from "./runners";

export function requireAdmin(runner: RunnerRow): void {
  if (!runner.isAdmin) throw new ApiError(403, "forbidden", "เฉพาะ RunKup Admin");
}

// ตัวเลขงานค้างของแอดมิน (ป้ายบนเมนู)
export async function countPendingApprovals(): Promise<number> {
  const [r] = await db.select({ n: count() }).from(events).where(eq(events.status, "pending_approval"));
  return r?.n ?? 0;
}

// คิวงานเก็บเงินที่รออนุมัติ เรียงเก่าสุดก่อน
export async function listApprovals() {
  const rows = await db
    .select({ event: events, handle: runners.handle, nickname: runners.nickname })
    .from(events)
    .innerJoin(runners, eq(runners.id, events.createdBy))
    .where(eq(events.status, "pending_approval"))
    .orderBy(asc(events.updatedAt));
  return rows.map((r) => toEventDto(r.event, { handle: r.handle, nickname: r.nickname }));
}

async function audit(adminId: number, action: string, targetType: string, targetId: number, note?: string | null) {
  await db.insert(adminActions).values({ adminId, action, targetType, targetId, note: note ?? null });
}

export async function approveEvent(admin: RunnerRow, event: EventRow, note?: string | null): Promise<EventRow> {
  if (event.status !== "pending_approval") throw new ApiError(409, "invalid_status", "งานนี้ไม่ได้รออนุมัติ");
  const [row] = await db
    .update(events)
    .set({ status: "published", publishedAt: new Date(), reviewNote: note ?? null, updatedAt: new Date() })
    .where(eq(events.id, event.id))
    .returning();
  await audit(admin.id, "approve_event", "event", event.id, note);
  return row;
}

export async function suspendEvent(admin: RunnerRow, event: EventRow, note?: string | null): Promise<EventRow> {
  const [row] = await db.update(events).set({ status: "suspended", reviewNote: note ?? null, updatedAt: new Date() }).where(eq(events.id, event.id)).returning();
  await audit(admin.id, "suspend_event", "event", event.id, note);
  return row;
}

export async function setRunnerSuspended(admin: RunnerRow, target: RunnerRow, suspended: boolean, note?: string | null): Promise<RunnerRow> {
  const [row] = await db.update(runners).set({ suspendedAt: suspended ? new Date() : null, updatedAt: new Date() }).where(eq(runners.id, target.id)).returning();
  await audit(admin.id, suspended ? "suspend_runner" : "unsuspend_runner", "runner", target.id, note);
  return row;
}

export async function listRunnersForAdmin(q?: string, limit = 100) {
  const term = q?.trim() ? `%${q.trim()}%` : null;
  const rows = await db
    .select()
    .from(runners)
    .where(term ? or(ilike(runners.handle, term), ilike(runners.fullName, term), ilike(runners.nickname, term), ilike(runners.runnerId, term)) : undefined)
    .orderBy(desc(runners.id))
    .limit(limit);
  return rows.map(toRunnerDto);
}

export async function listEventsForAdmin(status?: string, limit = 200) {
  const rows = await db
    .select({ event: events, handle: runners.handle, nickname: runners.nickname })
    .from(events)
    .innerJoin(runners, eq(runners.id, events.createdBy))
    .where(status ? eq(events.status, status) : undefined)
    .orderBy(desc(events.createdAt))
    .limit(limit);
  return rows.map((r) => toEventDto(r.event, { handle: r.handle, nickname: r.nickname }));
}

export async function listAudit(limit = 200) {
  const rows = await db
    .select({ a: adminActions, handle: runners.handle })
    .from(adminActions)
    .innerJoin(runners, eq(runners.id, adminActions.adminId))
    .orderBy(desc(adminActions.id))
    .limit(limit);
  return rows.map((r) => ({ id: r.a.id, action: r.a.action, targetType: r.a.targetType, targetId: r.a.targetId, note: r.a.note, admin: r.handle, createdAt: r.a.createdAt }));
}

// ปฏิเสธ → กลับเป็น draft พร้อมเหตุผลให้ organizer แก้แล้วส่งใหม่
export async function rejectEvent(admin: RunnerRow, event: EventRow, note: string): Promise<EventRow> {
  if (event.status !== "pending_approval") throw new ApiError(409, "invalid_status", "งานนี้ไม่ได้รออนุมัติ");
  const [row] = await db.update(events).set({ status: "draft", reviewNote: note, updatedAt: new Date() }).where(eq(events.id, event.id)).returning();
  await audit(admin.id, "reject_event", "event", event.id, note);
  return row;
}
