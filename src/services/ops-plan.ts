import { and, eq, inArray, isNull, notInArray, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { ApiError } from "@/lib/api";
import type { LngLat } from "@/lib/ops-geo";
import { computePlan, itemLabel, PLAN_DEFAULTS, SUPPLY_ITEMS, SUPPLY_KEYS, type PlanDistance, type PlanKey } from "@/lib/ops-calc";
import type { EventRow } from "./events";
import { opsDistances } from "./ops";
import { listStations } from "./ops-stations";
import { listDistanceRoutes } from "./routes";

const { events, opsDeliveries, opsStations, registrations, ACTIVE_REGISTRATION_STATUSES } = schema;

// นักวิ่งต่อระยะ: นับผู้สมัครที่ยังถือที่ ถ้ายังไม่มีใครสมัครใช้โควตาแทน
export async function planDistances(eventId: number): Promise<PlanDistance[]> {
  const [ds, rs, counts] = await Promise.all([
    opsDistances(eventId),
    listDistanceRoutes(eventId),
    db
      .select({ distanceId: registrations.distanceId, n: sql<number>`count(*)::int` })
      .from(registrations)
      .where(and(eq(registrations.eventId, eventId), inArray(registrations.status, [...ACTIVE_REGISTRATION_STATUSES])))
      .groupBy(registrations.distanceId),
  ]);
  const byDist = new Map(counts.map((c) => [c.distanceId, c.n]));
  return ds.map((d) => {
    const reg = byDist.get(d.id) ?? 0;
    const runners = reg || d.quota || 0;
    return {
      id: d.id,
      label: d.label,
      runners,
      runnersSource: reg ? "registrations" : d.quota ? "quota" : "none",
      coords: ((rs.find((r) => r.distanceId === d.id)?.coordinates ?? []) as LngLat[]),
    };
  });
}

export async function planFor(e: EventRow, teams: string[] | null = null) {
  const [ds, all] = await Promise.all([planDistances(e.id), listStations(e.id)]);
  const stations = teams ? all.filter((s) => teams.includes(s.team)) : all;
  const out = computePlan(ds, stations, e.opsPlanParams);
  if (teams) out.missingWaterKm = [];
  return {
    ...out,
    distances: ds.map((d) => ({ id: d.id, label: d.label, runners: d.runners, runnersSource: d.runnersSource, hasRoute: d.coords.length > 1 })),
    saved: e.opsPlanParams ?? {},
    defaults: PLAN_DEFAULTS,
  };
}

// แก้ค่าสูตร: ค่าว่าง/null = กลับไปใช้ค่าตั้งต้น · reset = ล้างทั้งหมด
export async function savePlanParams(e: EventRow, input: { params?: Record<string, number | null>; reset?: boolean }): Promise<EventRow> {
  const next: Record<string, number> = input.reset ? {} : { ...(e.opsPlanParams ?? {}) };
  if (!input.reset)
    for (const [k, v] of Object.entries(input.params ?? {})) {
      if (!(k in PLAN_DEFAULTS)) continue;
      if (v == null) delete next[k];
      else if (Number.isFinite(v) && v >= 0) next[k as PlanKey] = v;
    }
  const [row] = await db.update(events).set({ opsPlanParams: Object.keys(next).length ? next : null }).where(eq(events.id, e.id)).returning();
  return row;
}

// ตั้ง "ต้องการ (คน)" ของจุดตามที่สูตรแนะนำ (จุดน้ำ/แพทย์)
export async function applyNeed(e: EventRow): Promise<number> {
  const plan = await planFor(e);
  let n = 0;
  for (const r of plan.rows)
    if (r.vol && r.vol !== r.needCount) {
      await db.update(opsStations).set({ needCount: r.vol }).where(and(eq(opsStations.id, r.id), eq(opsStations.eventId, e.id)));
      n++;
    }
  return n;
}

// ---------- ส่งของ ----------
export type DeliveryRow = typeof opsDeliveries.$inferSelect;

export async function listDeliveries(eventId: number, teams: string[] | null = null) {
  const [all, allStations] = await Promise.all([db.select().from(opsDeliveries).where(eq(opsDeliveries.eventId, eventId)), listStations(eventId)]);
  const stations = teams ? allStations.filter((s) => teams.includes(s.team)) : allStations;
  const rows = all.filter((d) => stations.some((s) => s.id === d.stationId));
  const order = new Map(stations.map((s, i) => [s.id, i]));
  const deliveries = rows
    .sort((a, b) => (order.get(a.stationId) ?? 0) - (order.get(b.stationId) ?? 0) || SUPPLY_KEYS.indexOf(a.item as never) - SUPPLY_KEYS.indexOf(b.item as never) || a.id - b.id)
    .map((d) => ({ ...d, ...itemLabel(d.item) }));
  const used = new Set(deliveries.map((d) => d.stationId));
  const st = stations.filter((s) => used.has(s.id));
  return {
    items: SUPPLY_ITEMS,
    stations: st.map((s) => ({ id: s.id, code: s.code, name: s.name, kind: s.kind, team: s.team, kmMark: s.kmMark, lng: s.lng, lat: s.lat, note: s.note })),
    deliveries,
    summary: {
      total: deliveries.length,
      done: deliveries.filter((d) => d.deliveredAt).length,
      stations: st.length,
      stationsDone: st.filter((s) => deliveries.filter((d) => d.stationId === s.id).every((d) => d.deliveredAt)).length,
    },
  };
}

// สร้าง/อัปเดตใบส่งของจากสูตร: รายการที่ส่งถึงแล้วไม่แตะ, รายการจากสูตรที่ไม่อยู่ในผลใหม่และยังไม่ส่ง = ลบ, รายการเพิ่มเองคงไว้
export async function generateDeliveries(e: EventRow): Promise<number> {
  const plan = await planFor(e);
  return db.transaction(async (tx) => {
    const existing = await tx.select().from(opsDeliveries).where(eq(opsDeliveries.eventId, e.id));
    const key = (s: number, i: string) => `${s}|${i}`;
    const ex = new Map(existing.map((d) => [key(d.stationId, d.item), d]));
    const keep: number[] = [];
    let n = 0;
    for (const r of plan.rows)
      for (const k of SUPPLY_KEYS) {
        const v = r[k];
        if (!(typeof v === "number" && v > 0)) continue;
        const cur = ex.get(key(r.id, k));
        if (cur?.deliveredAt) {
          keep.push(cur.id);
          continue;
        }
        if (cur) {
          await tx.update(opsDeliveries).set({ qtyPlan: v, source: "calc" }).where(eq(opsDeliveries.id, cur.id));
          keep.push(cur.id);
        } else {
          const [row] = await tx.insert(opsDeliveries).values({ eventId: e.id, stationId: r.id, item: k, qtyPlan: v, source: "calc" }).returning({ id: opsDeliveries.id });
          keep.push(row.id);
        }
        n++;
      }
    const del = and(eq(opsDeliveries.eventId, e.id), eq(opsDeliveries.source, "calc"), isNull(opsDeliveries.deliveredAt));
    await tx.delete(opsDeliveries).where(keep.length ? and(del, notInArray(opsDeliveries.id, keep)) : del);
    return n;
  });
}

export async function addDelivery(e: EventRow, input: { stationId: number; item: string; qty: number }) {
  const [s] = await db.select({ id: opsStations.id }).from(opsStations).where(and(eq(opsStations.id, input.stationId), eq(opsStations.eventId, e.id))).limit(1);
  if (!s) throw new ApiError(404, "not_found", "ไม่พบจุดนี้");
  const raw = input.item.trim();
  const item = raw in SUPPLY_ITEMS ? raw : `other:${raw.replace(/^other:/, "").trim().slice(0, 40)}`;
  if (item === "other:") throw new ApiError(400, "validation_failed", "ใส่ชื่อของ");
  const [row] = await db
    .insert(opsDeliveries)
    .values({ eventId: e.id, stationId: s.id, item, qtyPlan: input.qty, source: "manual" })
    .onConflictDoUpdate({ target: [opsDeliveries.eventId, opsDeliveries.stationId, opsDeliveries.item], set: { qtyPlan: input.qty, source: "manual" } })
    .returning();
  return { ...row, ...itemLabel(row.item) };
}

async function getDelivery(eventId: number, id: number): Promise<DeliveryRow> {
  const [d] = await db.select().from(opsDeliveries).where(and(eq(opsDeliveries.id, id), eq(opsDeliveries.eventId, eventId))).limit(1);
  if (!d) throw new ApiError(404, "not_found", "ไม่พบรายการ");
  return d;
}

// ติ๊กส่งถึง / ยกเลิก / จำนวนที่ส่งจริง / หมายเหตุ (ผู้จัดและผู้ควบคุม)
export async function markDelivery(eventId: number, id: number, input: { delivered?: boolean; by?: string | null; qtySent?: number | null; note?: string | null }, teams: string[] | null = null) {
  const d = await getDelivery(eventId, id);
  if (teams) {
    const [st] = await db.select({ team: opsStations.team }).from(opsStations).where(eq(opsStations.id, d.stationId)).limit(1);
    if (!st || !teams.includes(st.team)) throw new ApiError(404, "not_found", "ไม่พบรายการ");
  }
  const delivered = input.delivered ?? Boolean(d.deliveredAt);
  const [row] = await db
    .update(opsDeliveries)
    .set({
      deliveredAt: delivered ? (d.deliveredAt ?? new Date()) : null,
      deliveredBy: delivered ? ((input.by !== undefined ? input.by : d.deliveredBy)?.trim().slice(0, 60) || null) : null,
      qtySent: input.qtySent !== undefined ? input.qtySent : d.qtySent,
      note: input.note !== undefined ? input.note?.trim().slice(0, 200) || null : d.note,
    })
    .where(eq(opsDeliveries.id, d.id))
    .returning();
  return { ...row, ...itemLabel(row.item) };
}

export async function deleteDelivery(eventId: number, id: number) {
  const d = await getDelivery(eventId, id);
  await db.delete(opsDeliveries).where(eq(opsDeliveries.id, d.id));
}
