import { and, desc, eq, inArray } from "drizzle-orm";
import { db, schema } from "@/db";
import { ApiError } from "@/lib/api";
import { fileUrl } from "@/lib/uploads";
import type { EventRow } from "./events";
import { checkinWindow, INCIDENT_KINDS } from "./ops-checkin";
import { listTeams } from "./ops-crew";

const { events, opsStations, opsCrew, opsCheckins, opsIncidents } = schema;

// สถานะคน: none = ยังไม่มา · ok = มาแล้ว (ในรัศมี/ยืนยัน/เช็กอินแทน) · outside = รอยืนยัน · out = เลิกงานแล้ว
export type PersonState = "none" | "ok" | "outside" | "out";
// สถานะจุด: empty = ไม่มีคนลง · waiting = ยังไม่มีใครมา · partial = มาบางส่วน · ready = มาครบตามที่ต้องการ · closed = เลิกงานครบ
export type StationState = "empty" | "waiting" | "partial" | "ready" | "closed";

export type ControlStatus = Awaited<ReturnType<typeof controlStatus>>;

export async function controlStatus(e: EventRow) {
  const [stations, crew, teams] = await Promise.all([db.select().from(opsStations).where(eq(opsStations.eventId, e.id)), db.select().from(opsCrew).where(eq(opsCrew.eventId, e.id)), listTeams(e.id)]);
  const checks = await db.select().from(opsCheckins).where(eq(opsCheckins.eventId, e.id)).orderBy(desc(opsCheckins.at));
  const lastOf = new Map<number, (typeof checks)[number]>();
  for (const c of checks) if (!lastOf.has(c.crewId)) lastOf.set(c.crewId, c);

  const person = (c: (typeof crew)[number]) => {
    const ck = lastOf.get(c.id);
    const state: PersonState = !ck ? "none" : ck.checkoutAt ? "out" : ck.result === "outside" && !ck.confirmedAt ? "outside" : "ok";
    return {
      crewId: c.id,
      name: c.name,
      rank: c.rank,
      phone: c.phone,
      role: c.role,
      team: c.team,
      bound: Boolean(c.deviceId),
      state,
      checkin: ck
        ? { id: ck.id, at: ck.at, result: ck.result, distanceM: ck.distanceM, confirmedAt: ck.confirmedAt, photoUrl: ck.photoPath ? fileUrl(ck.photoPath) : null, checkoutAt: ck.checkoutAt, checkoutResult: ck.checkoutResult, checkoutNote: ck.checkoutNote }
        : null,
    };
  };

  const out = stations
    .sort((a, b) => (a.kmMark ?? 999) - (b.kmMark ?? 999) || a.id - b.id)
    .map((s) => {
      const people = crew.filter((c) => c.stationId === s.id).map(person);
      const here = people.filter((p) => p.state === "ok" || p.state === "outside").length;
      const state: StationState = !people.length
        ? "empty"
        : people.every((p) => p.state === "out")
          ? "closed"
          : here === 0
            ? "waiting"
            : here >= Math.max(1, Math.min(s.needCount, people.length))
              ? "ready"
              : "partial";
      return { id: s.id, code: s.code, name: s.name, kind: s.kind, team: s.team, lng: s.lng, lat: s.lat, kmMark: s.kmMark, needCount: s.needCount, shiftStart: s.shiftStart, shiftEnd: s.shiftEnd, sector: s.sector, note: s.note, state, people };
    });

  const all = out.flatMap((s) => s.people);
  const openIncidents = await db.select({ id: opsIncidents.id }).from(opsIncidents).where(and(eq(opsIncidents.eventId, e.id), inArray(opsIncidents.status, ["new", "accepted"])));
  const w = checkinWindow(e);
  return {
    event: { id: e.id, title: e.title, startsAt: e.startsAt, status: e.status, schedule: e.opsSchedule, window: { date: w.date, open: w.open, close: w.close, isOpen: w.isOpen, anytime: w.anytime } },
    teams,
    stations: out,
    unassigned: crew.filter((c) => !c.stationId).map(person),
    totals: {
      stations: out.length,
      ready: out.filter((s) => s.state === "ready" || s.state === "closed").length,
      people: all.length,
      here: all.filter((p) => p.state === "ok").length,
      pending: all.filter((p) => p.state === "outside").length,
      out: all.filter((p) => p.state === "out").length,
      incidents: openIncidents.length,
    },
  };
}

async function crewOf(eventId: number, crewId: number) {
  const [c] = await db.select().from(opsCrew).where(and(eq(opsCrew.eventId, eventId), eq(opsCrew.id, crewId))).limit(1);
  if (!c) throw new ApiError(404, "not_found", "ไม่พบรายชื่อนี้");
  return c;
}
async function lastCheckin(crewId: number) {
  const [ck] = await db.select().from(opsCheckins).where(eq(opsCheckins.crewId, crewId)).orderBy(desc(opsCheckins.at)).limit(1);
  return ck;
}

export async function confirmCheckin(eventId: number, checkinId: number, by: number) {
  const [ck] = await db.select().from(opsCheckins).where(and(eq(opsCheckins.eventId, eventId), eq(opsCheckins.id, checkinId))).limit(1);
  if (!ck) throw new ApiError(404, "not_found", "ไม่พบการเช็กอินนี้");
  await db.update(opsCheckins).set({ confirmedAt: new Date(), confirmedBy: by }).where(eq(opsCheckins.id, ck.id));
}

export async function manualCheckin(eventId: number, crewId: number, by: number) {
  const c = await crewOf(eventId, crewId);
  const ck = await lastCheckin(c.id);
  if (ck && !ck.checkoutAt) throw new ApiError(409, "already_in", "คนนี้เช็กอินอยู่แล้ว");
  await db.insert(opsCheckins).values({ eventId, crewId: c.id, stationId: c.stationId, result: "manual", confirmedAt: new Date(), confirmedBy: by });
  await db.update(opsCrew).set({ status: "checked_in", updatedAt: new Date() }).where(eq(opsCrew.id, c.id));
}

export async function manualCheckout(eventId: number, crewId: number) {
  const c = await crewOf(eventId, crewId);
  const ck = await lastCheckin(c.id);
  if (!ck || ck.checkoutAt) throw new ApiError(409, "not_in", "คนนี้ยังไม่ได้เช็กอิน");
  await db.update(opsCheckins).set({ checkoutAt: new Date(), checkoutResult: "manual" }).where(eq(opsCheckins.id, ck.id));
  await db.update(opsCrew).set({ status: "done", updatedAt: new Date() }).where(eq(opsCrew.id, c.id));
}

export async function undoCheckout(eventId: number, crewId: number) {
  const c = await crewOf(eventId, crewId);
  const ck = await lastCheckin(c.id);
  if (!ck?.checkoutAt) throw new ApiError(409, "not_out", "คนนี้ยังไม่ได้เช็กเอาต์");
  await db.update(opsCheckins).set({ checkoutAt: null, checkoutLat: null, checkoutLng: null, checkoutDistanceM: null, checkoutResult: null, checkoutNote: null }).where(eq(opsCheckins.id, ck.id));
  await db.update(opsCrew).set({ status: "checked_in", updatedAt: new Date() }).where(eq(opsCrew.id, c.id));
}

export async function unbindDevice(eventId: number, crewId: number) {
  const c = await crewOf(eventId, crewId);
  await db.update(opsCrew).set({ deviceId: null, updatedAt: new Date() }).where(eq(opsCrew.id, c.id));
}

// ---------- เหตุการณ์ ----------
export async function listIncidents(eventId: number) {
  const rows = await db.select().from(opsIncidents).where(eq(opsIncidents.eventId, eventId)).orderBy(desc(opsIncidents.createdAt)).limit(200);
  const stations = await db.select({ id: opsStations.id, code: opsStations.code, name: opsStations.name, team: opsStations.team, lng: opsStations.lng, lat: opsStations.lat }).from(opsStations).where(eq(opsStations.eventId, eventId));
  const crew = await db.select({ id: opsCrew.id, name: opsCrew.name, phone: opsCrew.phone }).from(opsCrew).where(eq(opsCrew.eventId, eventId));
  return rows.map((r) => {
    const s = stations.find((x) => x.id === r.stationId);
    const c = crew.find((x) => x.id === r.crewId);
    return {
      id: r.id,
      kind: r.kind,
      kindLabel: INCIDENT_KINDS[r.kind] ?? r.kind,
      note: r.note,
      status: r.status,
      createdAt: r.createdAt,
      acceptedAt: r.acceptedAt,
      closedAt: r.closedAt,
      lat: r.lat ?? s?.lat ?? null,
      lng: r.lng ?? s?.lng ?? null,
      photoUrl: r.photoPath ? fileUrl(r.photoPath) : null,
      station: s ? { id: s.id, code: s.code, name: s.name, team: s.team } : null,
      reporter: c ? { name: c.name, phone: c.phone as string | null } : null,
    };
  });
}

export async function setIncidentStatus(eventId: number, id: number, action: "accept" | "close" | "reopen", by: number) {
  const [r] = await db.select().from(opsIncidents).where(and(eq(opsIncidents.eventId, eventId), eq(opsIncidents.id, id))).limit(1);
  if (!r) throw new ApiError(404, "not_found", "ไม่พบเหตุนี้");
  if (action === "accept") await db.update(opsIncidents).set({ status: "accepted", acceptedAt: new Date(), acceptedBy: by }).where(eq(opsIncidents.id, id));
  else if (action === "close") await db.update(opsIncidents).set({ status: "closed", closedAt: new Date() }).where(eq(opsIncidents.id, id));
  else await db.update(opsIncidents).set({ status: "new", closedAt: null }).where(eq(opsIncidents.id, id));
}

// ---------- ตั้งค่าวันงาน (ผู้จัด) ----------
export async function saveOpsSettings(e: EventRow, s: { checkinOpen?: string | null; checkinClose?: string | null; schedule?: string | null }) {
  const [row] = await db
    .update(events)
    .set({
      opsCheckinOpen: s.checkinOpen === undefined ? e.opsCheckinOpen : s.checkinOpen,
      opsCheckinClose: s.checkinClose === undefined ? e.opsCheckinClose : s.checkinClose,
      opsSchedule: s.schedule === undefined ? e.opsSchedule : s.schedule?.trim() || null,
      updatedAt: new Date(),
    })
    .where(eq(events.id, e.id))
    .returning();
  return row;
}

// มุมมองลิงก์ดูอย่างเดียว: เฉพาะจุดของฝ่ายที่ลิงก์เห็น ไม่มีเบอร์โทร ไม่มีคนที่ยังไม่ลงจุด
export function scopeStatus(st: ControlStatus, teams: string[] | null): ControlStatus {
  const stations = st.stations.filter((s) => !teams || teams.includes(s.team)).map((s) => ({ ...s, people: s.people.map((p) => ({ ...p, phone: null })) }));
  const all = stations.flatMap((s) => s.people);
  return {
    ...st,
    stations,
    unassigned: [],
    totals: { ...st.totals, stations: stations.length, ready: stations.filter((s) => s.state === "ready" || s.state === "closed").length, people: all.length, here: all.filter((p) => p.state === "ok").length, pending: all.filter((p) => p.state === "outside").length, out: all.filter((p) => p.state === "out").length },
  };
}

export function scopeIncidents(list: Awaited<ReturnType<typeof listIncidents>>, teams: string[] | null) {
  return list.filter((i) => !teams || (i.station && teams.includes(i.station.team))).map((i) => ({ ...i, reporter: i.reporter ? { name: i.reporter.name, phone: null } : null }));
}
