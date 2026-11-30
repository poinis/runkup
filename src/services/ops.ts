import { and, asc, eq, inArray, isNotNull, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { ApiError } from "@/lib/api";
import type { EventRow } from "./events";
import type { RunnerRow } from "./runners";

// Ops Room — ห้องควบคุมวันงานใน RunKup (ADR-0005)
// สิทธิ์: organizer (และ RunKup Admin) = ทุกอย่าง · controller = คุมวันงาน (ดูได้ แก้แผนไม่ได้)
// staff เดิมไม่ได้สิทธิ์ Ops Room (staff = เช็กอินนักวิ่ง/ตรวจสลิป)

const { events, eventRoles, distances, routes, opsStations, opsCrew } = schema;

export type OpsAccess = "organizer" | "controller";

export async function opsAccessOf(eventId: number, runner: Pick<RunnerRow, "id" | "isAdmin"> | null | undefined): Promise<OpsAccess | null> {
  if (!runner) return null;
  const [r] = await db
    .select({ role: eventRoles.role })
    .from(eventRoles)
    .where(and(eq(eventRoles.eventId, eventId), eq(eventRoles.runnerId, runner.id)))
    .limit(1);
  if (r?.role === "organizer" || runner.isAdmin) return "organizer";
  if (r?.role === "controller") return "controller";
  return null;
}

// need: "view" = organizer/controller · "plan" = organizer เท่านั้น
export async function requireOps(event: EventRow, runner: RunnerRow, need: "view" | "plan" = "view"): Promise<OpsAccess> {
  const access = await opsAccessOf(event.id, runner);
  if (!access) throw new ApiError(403, "forbidden", "เฉพาะผู้จัดและผู้ควบคุมวันงานของงานนี้");
  if (need === "plan" && access !== "organizer") throw new ApiError(403, "forbidden", "เฉพาะผู้จัดที่แก้แผนงานได้");
  if (!event.opsEnabledAt && need !== "plan") throw new ApiError(409, "ops_disabled", "ผู้จัดยังไม่ได้เปิดห้องควบคุมวันงาน");
  return access;
}

export function opsEligible(e: EventRow): boolean {
  return !["cancelled", "suspended"].includes(e.status);
}

export async function enableOps(e: EventRow): Promise<EventRow> {
  if (!opsEligible(e)) throw new ApiError(400, "not_eligible", "งานที่ยกเลิกหรือถูกระงับเปิดห้องควบคุมไม่ได้");
  if (e.opsEnabledAt) return e;
  const [row] = await db.update(events).set({ opsEnabledAt: new Date() }).where(eq(events.id, e.id)).returning();
  return row;
}

export type OpsDistance = { id: number; label: string; distanceM: number; quota: number; routeM: number | null };

export async function opsDistances(eventId: number): Promise<OpsDistance[]> {
  const ds = await db.select().from(distances).where(eq(distances.eventId, eventId)).orderBy(asc(distances.sortOrder), asc(distances.id));
  const rs = await db
    .select({ distanceId: routes.distanceId, distanceM: routes.distanceM, laps: routes.laps })
    .from(routes)
    .where(and(eq(routes.eventId, eventId), isNotNull(routes.distanceId)));
  const byDist = new Map(rs.map((r) => [r.distanceId!, r.distanceM * r.laps]));
  return ds.map((d) => ({ id: d.id, label: d.label, distanceM: d.distanceM, quota: d.quota, routeM: byDist.get(d.id) ?? null }));
}

export async function opsOverview(e: EventRow, access: OpsAccess) {
  const ds = await opsDistances(e.id);
  const [st] = await db.select({ n: sql<number>`count(*)::int`, need: sql<number>`coalesce(sum(${opsStations.needCount}),0)::int` }).from(opsStations).where(eq(opsStations.eventId, e.id));
  const [cr] = await db.select({ n: sql<number>`count(*)::int`, assigned: sql<number>`count(${opsCrew.stationId})::int` }).from(opsCrew).where(eq(opsCrew.eventId, e.id));
  return {
    event: { id: e.id, slug: e.slug, title: e.title, type: e.type, status: e.status, startsAt: e.startsAt, locationName: e.locationName, province: e.province, lat: e.lat, lng: e.lng },
    enabled: Boolean(e.opsEnabledAt),
    access,
    distances: ds,
    progress: { routes: ds.filter((d) => d.routeM !== null).length, distances: ds.length, stations: st?.n ?? 0, need: st?.need ?? 0, crew: cr?.n ?? 0, assigned: cr?.assigned ?? 0 },
  };
}

// มีงานที่เข้าห้องควบคุมได้ไหม (ผู้จัดทุกงาน / ผู้ควบคุมงานที่เปิดแล้ว) — ใช้ซ่อน/แสดงเมนู
export async function hasOpsRole(runnerId: number): Promise<boolean> {
  const rows = await db
    .select({ role: eventRoles.role, enabled: events.opsEnabledAt })
    .from(eventRoles)
    .innerJoin(events, eq(events.id, eventRoles.eventId))
    .where(and(eq(eventRoles.runnerId, runnerId), inArray(eventRoles.role, ["organizer", "controller"])))
    .limit(50);
  return rows.some((r) => r.role === "organizer" || r.enabled);
}

// งานที่ฉันเข้าห้องควบคุมได้ (ผู้จัดที่เปิดแล้ว / ผู้ควบคุม)
export async function myOpsEvents(runnerId: number) {
  return db
    .select({ id: events.id, slug: events.slug, title: events.title, startsAt: events.startsAt, role: eventRoles.role, enabled: sql<boolean>`${events.opsEnabledAt} is not null` })
    .from(eventRoles)
    .innerJoin(events, eq(events.id, eventRoles.eventId))
    .where(and(eq(eventRoles.runnerId, runnerId), inArray(eventRoles.role, ["organizer", "controller"]), isNotNull(events.opsEnabledAt)))
    .orderBy(asc(events.startsAt));
}
