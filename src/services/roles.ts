import { and, eq, inArray } from "drizzle-orm";
import { db, schema } from "@/db";
import { ApiError } from "@/lib/api";
import type { EventRow } from "./events";
import { getRunnerByHandle } from "./runners";

const { eventRoles, runners } = schema;

export async function listRoles(eventId: number) {
  const rows = await db
    .select({ role: eventRoles.role, handle: runners.handle, nickname: runners.nickname, runnerId: runners.runnerId, id: eventRoles.id })
    .from(eventRoles)
    .innerJoin(runners, eq(runners.id, eventRoles.runnerId))
    .where(eq(eventRoles.eventId, eventId))
    .orderBy(eventRoles.id);
  return rows;
}

export type InviteRole = "staff" | "controller";

// เชิญ Staff/Controller ด้วย Handle หรือ Runner ID (RK-xxxxxx); มีบทบาทอื่นอยู่แล้ว (ไม่ใช่ organizer) = เปลี่ยนบทบาท
export async function addStaff(event: EventRow, handleOrId: string, role: InviteRole = "staff"): Promise<void> {
  const q = handleOrId.trim().replace(/^@/, "");
  let runner = await getRunnerByHandle(q);
  if (!runner && /^RK-\d{6}$/i.test(q)) {
    const rows = await db.select().from(runners).where(eq(runners.runnerId, q.toUpperCase())).limit(1);
    runner = rows[0];
  }
  if (!runner) throw new ApiError(404, "not_found", "ไม่พบนักวิ่งตาม handle/Runner ID นี้");
  const existing = await db
    .select({ role: eventRoles.role })
    .from(eventRoles)
    .where(and(eq(eventRoles.eventId, event.id), eq(eventRoles.runnerId, runner.id)))
    .limit(1);
  if (existing[0]) {
    if (existing[0].role !== "organizer" && existing[0].role !== role) {
      await db.update(eventRoles).set({ role }).where(and(eq(eventRoles.eventId, event.id), eq(eventRoles.runnerId, runner.id)));
    }
    return;
  }
  await db.insert(eventRoles).values({ eventId: event.id, runnerId: runner.id, role });
}

export async function removeStaff(event: EventRow, handle: string): Promise<void> {
  const runner = await getRunnerByHandle(handle.replace(/^@/, ""));
  if (!runner) throw new ApiError(404, "not_found", "ไม่พบนักวิ่ง");
  await db.delete(eventRoles).where(and(eq(eventRoles.eventId, event.id), eq(eventRoles.runnerId, runner.id), inArray(eventRoles.role, ["staff", "controller"])));
}
