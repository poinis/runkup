import { and, asc, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { ApiError } from "@/lib/api";
import { decryptField, encryptField } from "@/lib/crypto";
import { fileUrl } from "@/lib/uploads";
import type { EventRow } from "./events";
import { checkinWindow, stationToken } from "./ops-checkin";
import { enqueue } from "./notifications";
import { ensurePool, poolOwnerOf, poolStatus } from "./ops-pool";
import { eventTeams, teamNames, teamRole } from "./ops-teams";
import type { RunnerRow } from "./runners";

const { events, runners, runnerPrivate, opsStations, opsCrew, opsCheckins, opsVolunteers, opsVolunteerPrefs, opsVolunteerPool, opsVolTeams } = schema;

export type VolunteerRow = typeof opsVolunteers.$inferSelect;
export type VolunteerStatus = "pending" | "confirmed" | "cancelled" | "cancelled_late" | "rejected";
const ACTIVE: VolunteerStatus[] = ["pending", "confirmed"];
const BKK = 7 * 3_600_000;

// ---------- ตั้งค่าการรับอาสา (ผู้จัด) ----------
export type VolunteerSettings = { open: boolean; auto: boolean; cancelHours: number; info: string | null; pay: number | null };
export const settingsOf = (e: EventRow): VolunteerSettings => ({ open: e.opsVolunteerOpen, auto: e.opsVolunteerAuto, cancelHours: e.opsVolunteerCancelHours, info: e.opsVolunteerInfo, pay: e.opsVolunteerPay });

export async function saveVolunteerSettings(e: EventRow, s: Partial<VolunteerSettings>): Promise<VolunteerSettings> {
  const [row] = await db
    .update(events)
    .set({
      opsVolunteerOpen: s.open ?? e.opsVolunteerOpen,
      opsVolunteerAuto: s.auto ?? e.opsVolunteerAuto,
      opsVolunteerCancelHours: s.cancelHours ?? e.opsVolunteerCancelHours,
      opsVolunteerInfo: s.info === undefined ? e.opsVolunteerInfo : s.info?.trim() || null,
      opsVolunteerPay: s.pay === undefined ? e.opsVolunteerPay : s.pay,
    })
    .where(eq(events.id, e.id))
    .returning();
  return settingsOf(row);
}

// ---------- ตำแหน่งที่เปิดรับ ----------
export async function openPositions(eventId: number) {
  const st = await db.select().from(opsStations).where(and(eq(opsStations.eventId, eventId), eq(opsStations.openVolunteer, true))).orderBy(asc(opsStations.sort), asc(opsStations.id));
  const taken = await db
    .select({ stationId: opsCrew.stationId, n: sql<number>`count(*)::int` })
    .from(opsCrew)
    .where(eq(opsCrew.eventId, eventId))
    .groupBy(opsCrew.stationId);
  const by = new Map(taken.map((t) => [t.stationId, t.n]));
  return st
    .sort((a, b) => (a.kmMark ?? 999) - (b.kmMark ?? 999) || a.id - b.id)
    .map((s) => ({ id: s.id, code: s.code, name: s.name, kind: s.kind, kmMark: s.kmMark, shiftStart: s.shiftStart, shiftEnd: s.shiftEnd, needCount: s.needCount, taken: by.get(s.id) ?? 0, lng: s.lng, lat: s.lat }));
}
export type Position = Awaited<ReturnType<typeof openPositions>>[number];

export const acceptingVolunteers = (e: EventRow) => Boolean(e.opsEnabledAt && e.opsVolunteerOpen && e.status === "published" && e.startsAt.getTime() > Date.now());

// เวลารายงานตัว = วันงาน + เวลาเข้าของจุด (หรือเวลาเปิดเช็กอิน) · เส้นตายยกเลิก = ก่อนหน้านั้น N ชม.
export function reportAt(e: EventRow, shiftStart: string | null): Date {
  const w = checkinWindow(e);
  return new Date(Date.parse(`${w.date}T${shiftStart ?? w.open}:00Z`) - BKK);
}
export const cancelDeadline = (e: EventRow, shiftStart: string | null) => new Date(reportAt(e, shiftStart).getTime() - e.opsVolunteerCancelHours * 3_600_000);

async function crewFromVolunteer(tx: typeof db, e: EventRow, v: VolunteerRow, stationId: number) {
  const [r] = await tx.select({ fullName: runners.fullName, phone: runners.phone }).from(runners).where(eq(runners.id, v.runnerId)).limit(1);
  const [tm] = v.teamId ? await tx.select({ name: opsVolTeams.name }).from(opsVolTeams).where(eq(opsVolTeams.id, v.teamId)).limit(1) : [];
  const [c] = await tx.insert(opsCrew).values({ eventId: e.id, name: r.fullName, phone: r.phone, team: "volunteer", unit: tm?.name ?? null, runnerId: v.runnerId, stationId, source: "volunteer" }).returning({ id: opsCrew.id });
  return c.id;
}

// ---------- ฝั่งอาสา ----------
export async function apply(e: EventRow, runner: RunnerRow, input: { prefs: number[]; note?: string | null; teamId?: number | null }) {
  if (!acceptingVolunteers(e)) throw new ApiError(409, "volunteer_closed", "งานนี้ไม่ได้เปิดรับอาสาสมัครแล้ว");
  const pos = await openPositions(e.id);
  const prefs = [...new Set(input.prefs)].slice(0, 3).filter((id) => pos.some((p) => p.id === id));
  if (!prefs.length) throw new ApiError(400, "validation_failed", "เลือกตำแหน่งอย่างน้อย 1 ตำแหน่ง");
  const [cur] = await db.select().from(opsVolunteers).where(and(eq(opsVolunteers.eventId, e.id), eq(opsVolunteers.runnerId, runner.id))).limit(1);
  if (cur && ACTIVE.includes(cur.status as VolunteerStatus)) throw new ApiError(409, "already_applied", "คุณสมัครเป็นอาสางานนี้แล้ว");
  if (cur?.status === "rejected") throw new ApiError(403, "rejected", "ผู้จัดไม่รับใบสมัครนี้ ติดต่อผู้จัดงาน");
  // งานที่ผูกทีมอาสา: ใบสมัครไปที่ทีม (มีหลายทีม = ผู้สมัครเลือก)
  const teams = await eventTeams(e.id);
  const teamId = teams.length ? (input.teamId ?? (teams.length === 1 ? teams[0].id : null)) : null;
  if (teams.length && !teams.some((t) => t.id === teamId)) throw new ApiError(400, "pick_team", "เลือกทีมอาสาที่จะสมัคร");
  const owner = poolOwnerOf(e, teamId);
  const pool = await poolStatus(owner, runner.id);
  if (pool === "rejected") throw new ApiError(403, "pool_rejected", teamId ? "ยังสมัครกับทีมอาสานี้ไม่ได้ ติดต่อหัวหน้าทีม" : "ยังสมัครงานของผู้จัดรายนี้ไม่ได้ ติดต่อผู้จัดงาน");

  // อนุมัติอัตโนมัติ (เฉพาะอาสาที่ผู้จัดรับเข้าคลังแล้ว): ลงตำแหน่งแรกที่ยังไม่เต็ม · ครั้งแรกรอผู้จัดยืนยัน
  const free = e.opsVolunteerAuto && (pool === "approved" || owner.ownerId === runner.id) ? prefs.find((id) => {
    const p = pos.find((x) => x.id === id)!;
    return p.taken < p.needCount;
  }) : undefined;
  return db.transaction(async (tx) => {
    const values = { status: free ? "confirmed" : "pending", teamId, note: input.note?.trim().slice(0, 300) || null, appliedAt: new Date(), decidedAt: free ? new Date() : null, decidedBy: null, cancelReason: null, cancelledAt: null, crewId: null };
    let v: VolunteerRow;
    if (cur) {
      [v] = await tx.update(opsVolunteers).set(values).where(eq(opsVolunteers.id, cur.id)).returning();
      await tx.delete(opsVolunteerPrefs).where(eq(opsVolunteerPrefs.volunteerId, cur.id));
    } else [v] = await tx.insert(opsVolunteers).values({ eventId: e.id, runnerId: runner.id, ...values }).returning();
    await tx.insert(opsVolunteerPrefs).values(prefs.map((stationId, i) => ({ volunteerId: v.id, stationId, rank: i + 1 })));
    if (free) {
      const crewId = await crewFromVolunteer(tx as unknown as typeof db, e, v, free);
      [v] = await tx.update(opsVolunteers).set({ crewId }).where(eq(opsVolunteers.id, v.id)).returning();
    }
    return { volunteer: v, station: free ? pos.find((p) => p.id === free)! : null, firstTime: pool !== "approved" };
  }).then(async (r) => {
    await ensurePool(owner, runner.id, false);
    return r;
  });
}

// รายการอาสาของฉันทุกงาน + เส้นตายยกเลิก + สลิป
export async function myVolunteering(runnerId: number) {
  const rows = await db
    .select({ v: opsVolunteers, e: events, st: opsStations })
    .from(opsVolunteers)
    .innerJoin(events, eq(events.id, opsVolunteers.eventId))
    .leftJoin(opsCrew, eq(opsCrew.id, opsVolunteers.crewId))
    .leftJoin(opsStations, eq(opsStations.id, opsCrew.stationId))
    .where(eq(opsVolunteers.runnerId, runnerId))
    .orderBy(desc(events.startsAt));
  const ids = rows.map((r) => r.v.id);
  const prefs = ids.length
    ? await db
        .select({ volunteerId: opsVolunteerPrefs.volunteerId, rank: opsVolunteerPrefs.rank, code: opsStations.code, name: opsStations.name })
        .from(opsVolunteerPrefs)
        .innerJoin(opsStations, eq(opsStations.id, opsVolunteerPrefs.stationId))
        .where(inArray(opsVolunteerPrefs.volunteerId, ids))
        .orderBy(asc(opsVolunteerPrefs.rank))
    : [];
  const now = Date.now();
  const tnames = await teamNames([...new Set(rows.map((x) => x.v.teamId).filter((t): t is number => t != null))]);
  return rows.map(({ v, e, st }) => {
    const deadline = cancelDeadline(e, st?.shiftStart ?? null);
    const w = checkinWindow(e);
    return {
      id: v.id,
      status: v.status,
      note: v.note,
      appliedAt: v.appliedAt,
      teamId: v.teamId,
      teamName: v.teamId ? (tnames.get(v.teamId) ?? null) : null,
      event: { id: e.id, slug: e.slug, title: e.title, startsAt: e.startsAt, locationName: e.locationName, info: e.opsVolunteerInfo },
      station: st ? { id: st.id, code: st.code, name: st.name, kind: st.kind, shiftStart: st.shiftStart, shiftEnd: st.shiftEnd, lat: st.lat, lng: st.lng } : null,
      prefs: prefs.filter((p) => p.volunteerId === v.id).map((p) => ({ rank: p.rank, code: p.code, name: p.name })),
      reportAt: reportAt(e, st?.shiftStart ?? null),
      cancelDeadline: deadline,
      canCancel: ACTIVE.includes(v.status as VolunteerStatus) && now < reportAt(e, st?.shiftStart ?? null).getTime(),
      lateCancel: v.status === "confirmed" && now > deadline.getTime(),
      canCheckin: v.status === "confirmed" && Boolean(st) && Boolean(e.opsEnabledAt) && w.isOpen,
      checkinOpensAt: w.open,
      pay: v.payAmount != null ? { amount: v.payAmount, paidAt: v.paidAt, slipUrl: v.paySlipPath ? fileUrl(v.paySlipPath) : null } : null,
    };
  });
}

async function mine(runnerId: number, id: number): Promise<VolunteerRow> {
  const [v] = await db.select().from(opsVolunteers).where(and(eq(opsVolunteers.id, id), eq(opsVolunteers.runnerId, runnerId))).limit(1);
  if (!v) throw new ApiError(404, "not_found", "ไม่พบรายการ");
  return v;
}

// ยกเลิกเอง: หลังเส้นตาย (และได้รับการยืนยันแล้ว) = ยกเลิกกระชั้น · ลบแถว Crew ออกจากจุด
export async function cancelMine(runnerId: number, id: number, reason: string | null) {
  const v = await mine(runnerId, id);
  if (!ACTIVE.includes(v.status as VolunteerStatus)) throw new ApiError(409, "not_cancellable", "รายการนี้ยกเลิกไม่ได้แล้ว");
  const [e] = await db.select().from(events).where(eq(events.id, v.eventId)).limit(1);
  const crew = v.crewId ? (await db.select().from(opsCrew).where(eq(opsCrew.id, v.crewId)).limit(1))[0] : undefined;
  const shift = crew?.stationId ? (await db.select({ s: opsStations.shiftStart }).from(opsStations).where(eq(opsStations.id, crew.stationId)).limit(1))[0]?.s ?? null : null;
  if (Date.now() >= reportAt(e, shift).getTime()) throw new ApiError(409, "not_cancellable", "เลยเวลารายงานตัวแล้ว แจ้งผู้จัดงานโดยตรง");
  if (crew && crew.status !== "confirmed") throw new ApiError(409, "not_cancellable", "เช็กอินแล้ว ยกเลิกไม่ได้");
  const late = v.status === "confirmed" && Date.now() > cancelDeadline(e, shift).getTime();
  await db.transaction(async (tx) => {
    await tx.update(opsVolunteers).set({ status: late ? "cancelled_late" : "cancelled", cancelReason: reason?.trim().slice(0, 200) || null, cancelledAt: new Date(), crewId: null }).where(eq(opsVolunteers.id, v.id));
    if (crew) await tx.delete(opsCrew).where(eq(opsCrew.id, crew.id));
  });
  return { late };
}

// เช็กอินกดครั้งเดียวจาก "งานอาสาของฉัน": ได้ token ของจุดตัวเอง + เลือกชื่อให้เลย
export async function checkinSession(runnerId: number, id: number) {
  const v = await mine(runnerId, id);
  if (v.status !== "confirmed" || !v.crewId) throw new ApiError(409, "not_confirmed", "ยังไม่ได้รับการยืนยันจากผู้จัด");
  const [c] = await db.select().from(opsCrew).where(eq(opsCrew.id, v.crewId)).limit(1);
  if (!c?.stationId) throw new ApiError(409, "no_station", "ผู้จัดยังไม่ได้ลงจุดให้คุณ");
  return { eventId: v.eventId, crewId: c.id, token: stationToken(v.eventId, c.stationId) };
}

// ---------- สถิติการมาช่วย ----------
export async function volunteerStats(runnerId: number) {
  const rows = await db
    .select({ v: opsVolunteers, e: events, shift: opsStations.shiftStart, first: sql<Date | null>`(select min(${opsCheckins.at}) from ${opsCheckins} where ${opsCheckins.crewId} = ${opsVolunteers.crewId})` })
    .from(opsVolunteers)
    .innerJoin(events, eq(events.id, opsVolunteers.eventId))
    .leftJoin(opsCrew, eq(opsCrew.id, opsVolunteers.crewId))
    .leftJoin(opsStations, eq(opsStations.id, opsCrew.stationId))
    .where(eq(opsVolunteers.runnerId, runnerId));
  let came = 0;
  let onTime = 0;
  let noShow = 0;
  for (const r of rows) {
    if (r.v.status !== "confirmed") continue;
    const first = r.first ? new Date(r.first) : null;
    if (first) {
      came++;
      if (first.getTime() <= reportAt(r.e, r.shift).getTime() + 5 * 60_000) onTime++;
    } else if (checkinWindow(r.e).endsAt(null) < Date.now()) noShow++;
  }
  return { came, onTime, late: came - onTime, noShow, cancelledLate: rows.filter((r) => r.v.status === "cancelled_late").length };
}

// ---------- ฝั่งผู้จัด ----------
// viewer: organizer = ทุกใบ (เงิน/คลังเฉพาะที่ผู้จัดดูแลเอง) · controller = ทุกใบไม่มีเงิน · { teamId } = เฉพาะของทีม พร้อมเงิน
export type AppViewer = "organizer" | "controller" | { teamId: number };
export async function listApplications(e: EventRow, viewer: AppViewer) {
  const teamScope = typeof viewer === "object" ? viewer.teamId : null;
  const rows = await db
    .select({ v: opsVolunteers, r: { id: runners.id, runnerId: runners.runnerId, handle: runners.handle, fullName: runners.fullName, nickname: runners.nickname, phone: runners.phone, avatarPath: runners.avatarPath }, stationId: opsCrew.stationId, crewStatus: opsCrew.status })
    .from(opsVolunteers)
    .innerJoin(runners, eq(runners.id, opsVolunteers.runnerId))
    .leftJoin(opsCrew, eq(opsCrew.id, opsVolunteers.crewId))
    .where(teamScope ? and(eq(opsVolunteers.eventId, e.id), eq(opsVolunteers.teamId, teamScope)) : eq(opsVolunteers.eventId, e.id))
    .orderBy(sql`case ${opsVolunteers.status} when 'pending' then 0 when 'confirmed' then 1 else 2 end`, asc(opsVolunteers.appliedAt));
  const mine = (v: VolunteerRow) => (teamScope ? v.teamId === teamScope : viewer === "organizer" && v.teamId == null);
  const withMoney = viewer !== "controller";
  const names = await teamNames([...new Set(rows.map((x) => x.v.teamId).filter((t): t is number => t != null))]);
  const ids = rows.map((x) => x.v.id);
  const prefs = ids.length ? await db.select().from(opsVolunteerPrefs).where(inArray(opsVolunteerPrefs.volunteerId, ids)).orderBy(asc(opsVolunteerPrefs.rank)) : [];
  const priv = withMoney && rows.length ? await db.select().from(runnerPrivate).where(inArray(runnerPrivate.runnerId, rows.map((x) => x.r.id))) : [];
  const stats = new Map(await Promise.all(rows.map(async (x) => [x.r.id, await volunteerStats(x.r.id)] as const)));
  const pools = rows.length
    ? await db
        .select({ runnerId: opsVolunteerPool.runnerId, status: opsVolunteerPool.status, tags: opsVolunteerPool.tags })
        .from(opsVolunteerPool)
        .where(and(teamScope ? eq(opsVolunteerPool.teamId, teamScope) : and(eq(opsVolunteerPool.ownerId, e.createdBy), isNull(opsVolunteerPool.teamId)), inArray(opsVolunteerPool.runnerId, rows.map((x) => x.r.id))))
    : [];
  return rows.map(({ v, r, stationId, crewStatus }) => {
    const p = priv.find((x) => x.runnerId === r.id);
    const money = withMoney && mine(v);
    const bank =
      money && v.status === "confirmed" && p
        ? { name: p.bankName, account: p.bankAccountEnc ? safeDecrypt(p.bankAccountEnc) : null, holder: p.bankHolder, qrUrl: p.bankQrPath ? fileUrl(p.bankQrPath) : null }
        : null;
    return {
      id: v.id,
      status: v.status,
      note: v.note,
      appliedAt: v.appliedAt,
      cancelReason: v.cancelReason,
      teamId: v.teamId,
      teamName: v.teamId ? (names.get(v.teamId) ?? null) : null,
      canManage: mine(v),
      runner: { id: r.id, runnerId: r.runnerId, handle: r.handle, name: r.fullName, nickname: r.nickname, phone: v.status === "confirmed" || v.status === "pending" ? r.phone : null, avatarUrl: r.avatarPath ? fileUrl(r.avatarPath) : null },
      stats: stats.get(r.id)!,
      pool: money && r.id !== e.createdBy ? (pools.find((x) => x.runnerId === r.id) ?? null) : null,
      prefs: prefs.filter((x) => x.volunteerId === v.id).map((x) => x.stationId),
      crewId: v.crewId,
      stationId,
      crewStatus,
      ...(money ? { score: v.score, scoreNote: v.scoreNote, payAmount: v.payAmount, paidAt: v.paidAt, slipUrl: v.paySlipPath ? fileUrl(v.paySlipPath) : null, bank } : {}),
    };
  });
}

function safeDecrypt(s: string): string | null {
  try {
    return decryptField(s);
  } catch {
    return null;
  }
}

// teamId = ผู้ทำรายการเป็นทีมนั้น · null = ผู้จัด (จัดการได้เฉพาะใบที่ไม่มีทีมดูแล)
async function getApp(eventId: number, id: number, teamId: number | null = null): Promise<VolunteerRow> {
  const [v] = await db.select().from(opsVolunteers).where(and(eq(opsVolunteers.id, id), eq(opsVolunteers.eventId, eventId))).limit(1);
  if (!v || (teamId && v.teamId !== teamId)) throw new ApiError(404, "not_found", "ไม่พบใบสมัคร");
  if (!teamId && v.teamId) throw new ApiError(403, "team_managed", "ใบสมัครนี้ทีมอาสาเป็นผู้ดูแล");
  return v;
}

async function stationFor(e: EventRow, stationId: number, teamId: number | null) {
  const [st] = await db.select().from(opsStations).where(and(eq(opsStations.id, stationId), eq(opsStations.eventId, e.id))).limit(1);
  if (!st || (teamId && !st.openVolunteer)) throw new ApiError(404, "not_found", "ไม่พบจุดนี้");
  return st;
}

export async function approve(e: EventRow, id: number, stationId: number, by: RunnerRow, teamId: number | null = null) {
  const v = await getApp(e.id, id, teamId);
  if (v.status !== "pending") throw new ApiError(409, "not_pending", "ใบสมัครนี้ไม่ได้รออนุมัติ");
  const st = await stationFor(e, stationId, teamId);
  await db.transaction(async (tx) => {
    const crewId = await crewFromVolunteer(tx as unknown as typeof db, e, v, st.id);
    await tx.update(opsVolunteers).set({ status: "confirmed", crewId, decidedAt: new Date(), decidedBy: by.id }).where(eq(opsVolunteers.id, v.id));
  });
  await ensurePool(poolOwnerOf(e, teamId), v.runnerId, true);
  await enqueue(v.runnerId, "volunteer_confirmed", { eventTitle: e.title, startsAt: e.startsAt.toISOString(), station: `${st.code ? `${st.code} ` : ""}${st.name}`, reportAt: reportAt(e, st.shiftStart).toISOString() }, `vol-ok-${v.id}-${st.id}`);
}

export async function reject(e: EventRow, id: number, reason: string | null, by: RunnerRow, teamId: number | null = null) {
  const v = await getApp(e.id, id, teamId);
  if (v.status !== "pending") throw new ApiError(409, "not_pending", "ใบสมัครนี้ไม่ได้รออนุมัติ");
  await db.update(opsVolunteers).set({ status: "rejected", cancelReason: reason?.trim().slice(0, 200) || null, decidedAt: new Date(), decidedBy: by.id }).where(eq(opsVolunteers.id, v.id));
  await enqueue(v.runnerId, "volunteer_rejected", { eventTitle: e.title, reason: reason ?? "" }, `vol-no-${v.id}`);
}

// ให้คะแนน (1–5, ไม่แสดงให้อาสา) และค่าตอบแทน
export async function rateAndPay(e: EventRow, id: number, input: { score?: number | null; scoreNote?: string | null; payAmount?: number | null; paid?: boolean }, teamId: number | null = null) {
  const v = await getApp(e.id, id, teamId);
  if (v.status !== "confirmed") throw new ApiError(409, "not_confirmed", "ให้คะแนน/จ่ายได้เฉพาะอาสาที่ยืนยันแล้ว");
  const [row] = await db
    .update(opsVolunteers)
    .set({
      score: input.score === undefined ? v.score : input.score,
      scoreNote: input.scoreNote === undefined ? v.scoreNote : input.scoreNote?.trim().slice(0, 300) || null,
      payAmount: input.payAmount === undefined ? v.payAmount : input.payAmount,
      paidAt: input.paid === undefined ? v.paidAt : input.paid ? (v.paidAt ?? new Date()) : null,
    })
    .where(eq(opsVolunteers.id, v.id))
    .returning();
  return row;
}

export async function setPaySlip(e: EventRow, id: number, rel: string, teamId: number | null = null) {
  const v = await getApp(e.id, id, teamId);
  if (v.status !== "confirmed") throw new ApiError(409, "not_confirmed", "แนบสลิปได้เฉพาะอาสาที่ยืนยันแล้ว");
  await db.update(opsVolunteers).set({ paySlipPath: rel, paidAt: v.paidAt ?? new Date(), payAmount: v.payAmount ?? (teamId ? null : e.opsVolunteerPay) }).where(eq(opsVolunteers.id, v.id));
}

// ไฟล์ ops/<eventId>/vslip-* : อาสาเจ้าของสลิปเปิดดูได้
export async function ownsSlip(runnerId: number, rel: string): Promise<boolean> {
  const [v] = await db.select({ id: opsVolunteers.id }).from(opsVolunteers).where(and(eq(opsVolunteers.runnerId, runnerId), eq(opsVolunteers.paySlipPath, rel))).limit(1);
  return Boolean(v);
}

// QR รับเงินของอาสา: เจ้าของ หรือผู้จัดของงานที่อาสาคนนี้ได้รับการยืนยัน
export async function canSeeBankQr(viewer: Pick<RunnerRow, "id" | "isAdmin"> | null | undefined, ownerId: number, opsAccess: (eventId: number) => Promise<string | null>): Promise<boolean> {
  if (!viewer) return false;
  if (viewer.id === ownerId || viewer.isAdmin) return true;
  const evs = await db.select({ eventId: opsVolunteers.eventId, teamId: opsVolunteers.teamId }).from(opsVolunteers).where(and(eq(opsVolunteers.runnerId, ownerId), eq(opsVolunteers.status, "confirmed")));
  for (const { eventId, teamId } of evs) {
    if (teamId) {
      if (await teamRole(teamId, viewer.id)) return true; // ทีมที่จ่ายเงินอาสาคนนี้
    } else if ((await opsAccess(eventId)) === "organizer") return true;
  }
  return false;
}

// ---------- บัญชีรับเงินของฉัน ----------
export async function myBank(runnerId: number) {
  const [p] = await db.select().from(runnerPrivate).where(eq(runnerPrivate.runnerId, runnerId)).limit(1);
  return { name: p?.bankName ?? null, account: p?.bankAccountEnc ? safeDecrypt(p.bankAccountEnc) : null, holder: p?.bankHolder ?? null, qrUrl: p?.bankQrPath ? fileUrl(p.bankQrPath) : null };
}

export async function saveMyBank(runnerId: number, input: { name?: string | null; account?: string | null; holder?: string | null; qrPath?: string | null }) {
  const set: Partial<typeof runnerPrivate.$inferInsert> = { updatedAt: new Date() };
  if (input.name !== undefined) set.bankName = input.name?.trim().slice(0, 60) || null;
  if (input.account !== undefined) {
    const acc = input.account?.replace(/[^0-9-]/g, "").slice(0, 30) || null;
    set.bankAccountEnc = acc ? encryptField(acc) : null;
  }
  if (input.holder !== undefined) set.bankHolder = input.holder?.trim().slice(0, 100) || null;
  if (input.qrPath !== undefined) set.bankQrPath = input.qrPath;
  await db.insert(runnerPrivate).values({ runnerId, ...set }).onConflictDoUpdate({ target: runnerPrivate.runnerId, set });
  return myBank(runnerId);
}

// ใบสมัครของฉันในงานนี้ (หน้าสมัคร)
export async function myApplication(eventId: number, runnerId: number) {
  const [v] = await db.select().from(opsVolunteers).where(and(eq(opsVolunteers.eventId, eventId), eq(opsVolunteers.runnerId, runnerId))).limit(1);
  return v ? { id: v.id, status: v.status } : null;
}

export async function hasVolunteered(runnerId: number): Promise<boolean> {
  const [v] = await db.select({ id: opsVolunteers.id }).from(opsVolunteers).where(eq(opsVolunteers.runnerId, runnerId)).limit(1);
  return Boolean(v);
}

// ผู้จัดเพิ่มอาสาจากคลังลงจุดในงานนี้เลย (ยืนยันทันที ไม่ต้องรอสมัคร)
export async function addFromPool(e: EventRow, runnerId: number, stationId: number, by: RunnerRow, teamId: number | null = null) {
  if ((await poolStatus(poolOwnerOf(e, teamId), runnerId)) !== "approved") throw new ApiError(409, "not_in_pool", "เพิ่มได้เฉพาะอาสาที่รับเข้าคลังแล้ว");
  const st = await stationFor(e, stationId, teamId);
  const [cur] = await db.select().from(opsVolunteers).where(and(eq(opsVolunteers.eventId, e.id), eq(opsVolunteers.runnerId, runnerId))).limit(1);
  if (cur?.status === "confirmed") throw new ApiError(409, "already_confirmed", "อาสาคนนี้อยู่ในงานนี้แล้ว");
  if (cur && ["pending"].includes(cur.status) && (cur.teamId ?? null) !== teamId) throw new ApiError(409, "other_owner", "อาสาคนนี้สมัครงานนี้ผ่านผู้ดูแลอื่นอยู่");
  await db.transaction(async (tx) => {
    const values = { status: "confirmed", teamId, decidedAt: new Date(), decidedBy: by.id, cancelReason: null, cancelledAt: null, crewId: null };
    let v: VolunteerRow;
    if (cur) {
      [v] = await tx.update(opsVolunteers).set(values).where(eq(opsVolunteers.id, cur.id)).returning();
      await tx.delete(opsVolunteerPrefs).where(eq(opsVolunteerPrefs.volunteerId, cur.id));
    } else [v] = await tx.insert(opsVolunteers).values({ eventId: e.id, runnerId, note: teamId ? "ทีมเพิ่มจากคลังอาสา" : "ผู้จัดเพิ่มจากคลังอาสา", ...values }).returning();
    await tx.insert(opsVolunteerPrefs).values({ volunteerId: v.id, stationId: st.id, rank: 1 });
    const crewId = await crewFromVolunteer(tx as unknown as typeof db, e, v, st.id);
    await tx.update(opsVolunteers).set({ crewId }).where(eq(opsVolunteers.id, v.id));
  });
  await enqueue(runnerId, "volunteer_confirmed", { eventTitle: e.title, startsAt: e.startsAt.toISOString(), station: `${st.code ? `${st.code} ` : ""}${st.name}`, reportAt: reportAt(e, st.shiftStart).toISOString() }, `vol-pool-${e.id}-${runnerId}-${st.id}`);
}
