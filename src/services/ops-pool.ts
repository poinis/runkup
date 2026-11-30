import { and, desc, eq, inArray, isNull, type SQL } from "drizzle-orm";
import { db, schema } from "@/db";
import { ApiError } from "@/lib/api";
import { fileUrl } from "@/lib/uploads";
import type { EventRow } from "./events";
import { checkinWindow } from "./ops-checkin";

const { events, runners, opsCrew, opsCheckins, opsStations, opsVolunteers, opsVolunteerPool } = schema;

// คลังอาสา: ของผู้จัด (owner = ผู้สร้างงาน) หรือของทีมอาสา — รับเข้าคลังครั้งเดียว ใช้ได้ทุกงานของเจ้าของคลัง
export type PoolStatus = "pending" | "approved" | "rejected";
export type PoolOwner = { ownerId: number; teamId?: undefined } | { teamId: number; ownerId?: undefined };
export const poolOwnerOf = (e: Pick<EventRow, "createdBy">, teamId?: number | null): PoolOwner => (teamId ? { teamId } : { ownerId: e.createdBy });
const ownerCond = (o: PoolOwner): SQL => (o.teamId ? eq(opsVolunteerPool.teamId, o.teamId) : and(eq(opsVolunteerPool.ownerId, o.ownerId!), isNull(opsVolunteerPool.teamId))!);
// ประวัติที่นับเข้าคลัง: งานของผู้จัดที่ผู้จัดดูแลเอง / ใบสมัครที่ทีมดูแล
const histCond = (o: PoolOwner): SQL => (o.teamId ? eq(opsVolunteers.teamId, o.teamId) : and(eq(events.createdBy, o.ownerId!), isNull(opsVolunteers.teamId))!);

export async function poolStatus(o: PoolOwner, runnerId: number): Promise<PoolStatus | null> {
  const [p] = await db.select({ s: opsVolunteerPool.status }).from(opsVolunteerPool).where(and(ownerCond(o), eq(opsVolunteerPool.runnerId, runnerId))).limit(1);
  return (p?.s as PoolStatus) ?? null;
}

// เพิ่มเข้าคลังถ้ายังไม่มี · approved=true (ผู้จัดยืนยันใบสมัคร/เพิ่มเอง) เลื่อน pending → approved แต่ไม่แตะ rejected
export async function ensurePool(o: PoolOwner, runnerId: number, approved: boolean, source: "apply" | "organizer" = "apply") {
  if (o.ownerId === runnerId) return;
  await db
    .insert(opsVolunteerPool)
    .values({ ownerId: o.ownerId ?? null, teamId: o.teamId ?? null, runnerId, status: approved ? "approved" : "pending", source, decidedAt: approved ? new Date() : null })
    .onConflictDoNothing();
  if (approved)
    await db
      .update(opsVolunteerPool)
      .set({ status: "approved", decidedAt: new Date() })
      .where(and(ownerCond(o), eq(opsVolunteerPool.runnerId, runnerId), eq(opsVolunteerPool.status, "pending")));
}

type Hist = { volunteerId: number; eventId: number; title: string; slug: string; startsAt: Date; status: string; came: boolean; noShow: boolean; score: number | null; scoreNote: string | null; payAmount: number | null; paidAt: Date | null; station: string | null };

// ประวัติของอาสาในงานของผู้จัดคนนี้ (ใหม่ → เก่า)
async function histories(o: PoolOwner, runnerIds: number[]): Promise<Map<number, Hist[]>> {
  const out = new Map<number, Hist[]>();
  if (!runnerIds.length) return out;
  const rows = await db
    .select({ v: opsVolunteers, e: events, code: opsStations.code, stName: opsStations.name })
    .from(opsVolunteers)
    .innerJoin(events, eq(events.id, opsVolunteers.eventId))
    .leftJoin(opsCrew, eq(opsCrew.id, opsVolunteers.crewId))
    .leftJoin(opsStations, eq(opsStations.id, opsCrew.stationId))
    .where(and(histCond(o), inArray(opsVolunteers.runnerId, runnerIds)))
    .orderBy(desc(events.startsAt));
  const crewIds = rows.map((r) => r.v.crewId).filter((x): x is number => x != null);
  const came = new Set(crewIds.length ? (await db.selectDistinct({ c: opsCheckins.crewId }).from(opsCheckins).where(inArray(opsCheckins.crewId, crewIds))).map((x) => x.c) : []);
  for (const { v, e, code, stName } of rows) {
    const c = v.crewId != null && came.has(v.crewId);
    const h: Hist = {
      volunteerId: v.id,
      eventId: e.id,
      title: e.title,
      slug: e.slug,
      startsAt: e.startsAt,
      status: v.status,
      came: c,
      noShow: v.status === "confirmed" && !c && checkinWindow(e).endsAt(null) < Date.now(),
      score: v.score,
      scoreNote: v.scoreNote,
      payAmount: v.payAmount,
      paidAt: v.paidAt,
      station: stName ? `${code ? `${code} · ` : ""}${stName}` : null,
    };
    out.set(v.runnerId, [...(out.get(v.runnerId) ?? []), h]);
  }
  return out;
}

export async function listPool(o: PoolOwner) {
  const rows = await db
    .select({ p: opsVolunteerPool, r: { id: runners.id, runnerId: runners.runnerId, handle: runners.handle, fullName: runners.fullName, nickname: runners.nickname, phone: runners.phone, avatarPath: runners.avatarPath, deletedAt: runners.deletedAt } })
    .from(opsVolunteerPool)
    .innerJoin(runners, eq(runners.id, opsVolunteerPool.runnerId))
    .where(ownerCond(o));
  const hist = await histories(o, rows.map((x) => x.r.id));
  const order: Record<string, number> = { pending: 0, approved: 1, rejected: 2 };
  return rows
    .filter((x) => !x.r.deletedAt && x.r.id !== o.ownerId)
    .map(({ p, r }) => {
      const h = hist.get(r.id) ?? [];
      const scores = h.map((x) => x.score).filter((x): x is number => x != null);
      return {
        runnerId: r.id,
        rkId: r.runnerId,
        handle: r.handle,
        name: r.fullName,
        nickname: r.nickname,
        phone: r.phone,
        avatarUrl: r.avatarPath ? fileUrl(r.avatarPath) : null,
        status: p.status as PoolStatus,
        tags: p.tags ? p.tags.split(",").map((t) => t.trim()).filter(Boolean) : [],
        note: p.note,
        source: p.source,
        createdAt: p.createdAt,
        stats: {
          events: h.filter((x) => !["cancelled", "rejected"].includes(x.status)).length,
          came: h.filter((x) => x.came).length,
          bad: h.filter((x) => x.status === "cancelled_late" || x.noShow).length,
          avgScore: scores.length ? Math.round((scores.reduce((a, b) => a + b, 0) / scores.length) * 10) / 10 : null,
          paidTotal: h.reduce((s, x) => s + (x.paidAt ? (x.payAmount ?? 0) : 0), 0),
          lastAt: h[0]?.startsAt ?? null,
        },
        history: h,
      };
    })
    .sort((a, b) => order[a.status] - order[b.status] || a.name.localeCompare(b.name, "th"));
}
export type PoolEntry = Awaited<ReturnType<typeof listPool>>[number];

const cleanTags = (tags: string[]) => [...new Set(tags.map((t) => t.replace(/,/g, " ").trim().slice(0, 30)).filter(Boolean))].slice(0, 12).join(", ") || null;

export async function updatePool(o: PoolOwner, runnerId: number, input: { status?: PoolStatus; tags?: string[]; note?: string | null }) {
  const [p] = await db.select().from(opsVolunteerPool).where(and(ownerCond(o), eq(opsVolunteerPool.runnerId, runnerId))).limit(1);
  if (!p) throw new ApiError(404, "not_found", "ไม่พบอาสาในคลังของคุณ");
  await db
    .update(opsVolunteerPool)
    .set({
      status: input.status ?? p.status,
      decidedAt: input.status && input.status !== p.status ? new Date() : p.decidedAt,
      tags: input.tags === undefined ? p.tags : cleanTags(input.tags),
      note: input.note === undefined ? p.note : input.note?.trim().slice(0, 500) || null,
    })
    .where(eq(opsVolunteerPool.id, p.id));
}

// อาสาในคลัง (รับแล้ว) ที่ยังไม่ได้อยู่ในงานนี้ — ให้ผู้จัดเพิ่มลงจุดได้เลย
export async function poolCandidates(e: EventRow, teamId: number | null = null) {
  const pool = (await listPool(poolOwnerOf(e, teamId))).filter((p) => p.status === "approved");
  const inEvent = new Set(
    (await db.select({ r: opsVolunteers.runnerId }).from(opsVolunteers).where(and(eq(opsVolunteers.eventId, e.id), inArray(opsVolunteers.status, ["pending", "confirmed"])))).map((x) => x.r),
  );
  return pool.filter((p) => !inEvent.has(p.runnerId)).map(({ history: _h, ...p }) => p);
}
