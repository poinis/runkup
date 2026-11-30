import { randomBytes } from "node:crypto";
import { and, asc, desc, eq, inArray, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { ApiError } from "@/lib/api";
import type { EventRow } from "./events";
import type { RunnerRow } from "./runners";

const { events, runners, opsVolTeams, opsVolTeamMembers, opsEventTeams, opsVolunteers, opsStations } = schema;

// ทีมอาสาแยกหน่วย (แบบ Montira): ส่วนใครส่วนมันแต่รวมกันได้
// ทีมมีหัวหน้า/ทีมงาน คลังอาสา และค่าตอบแทนของตัวเอง · ผูกเข้างานด้วยรหัสเชิญที่ผู้จัดออก
// ผู้จัดเห็นอาสาของทีมแค่ชื่อ เบอร์ จุด และสถานะ — ไม่เห็นบัญชี/ค่าตอบแทน/คะแนน/คลังของทีม
export type TeamRole = "leader" | "staff";
export type TeamRow = typeof opsVolTeams.$inferSelect;

export async function teamRole(teamId: number, runnerId: number | undefined): Promise<TeamRole | null> {
  if (!runnerId) return null;
  const [m] = await db.select({ role: opsVolTeamMembers.role }).from(opsVolTeamMembers).where(and(eq(opsVolTeamMembers.teamId, teamId), eq(opsVolTeamMembers.runnerId, runnerId))).limit(1);
  return (m?.role as TeamRole) ?? null;
}

export async function requireTeam(teamId: number, runner: RunnerRow, need: TeamRole = "staff"): Promise<{ team: TeamRow; role: TeamRole }> {
  const [team] = await db.select().from(opsVolTeams).where(eq(opsVolTeams.id, teamId)).limit(1);
  const role = team ? await teamRole(team.id, runner.id) : null;
  if (!team || !role) throw new ApiError(404, "not_found", "ไม่พบทีม หรือคุณไม่ได้อยู่ในทีมนี้");
  if (need === "leader" && role !== "leader") throw new ApiError(403, "forbidden", "เฉพาะหัวหน้าทีม");
  return { team, role };
}

export async function myTeams(runnerId: number) {
  return db
    .select({ id: opsVolTeams.id, name: opsVolTeams.name, role: opsVolTeamMembers.role })
    .from(opsVolTeamMembers)
    .innerJoin(opsVolTeams, eq(opsVolTeams.id, opsVolTeamMembers.teamId))
    .where(eq(opsVolTeamMembers.runnerId, runnerId))
    .orderBy(asc(opsVolTeams.name));
}

export async function createTeam(runner: RunnerRow, input: { name: string; about?: string | null }) {
  return db.transaction(async (tx) => {
    const [t] = await tx.insert(opsVolTeams).values({ name: input.name.trim().slice(0, 80), about: input.about?.trim().slice(0, 500) || null, createdBy: runner.id }).returning();
    await tx.insert(opsVolTeamMembers).values({ teamId: t.id, runnerId: runner.id, role: "leader" });
    return t;
  });
}

export async function updateTeam(teamId: number, input: { name?: string; about?: string | null }) {
  const set: Partial<TeamRow> = {};
  if (input.name !== undefined) set.name = input.name.trim().slice(0, 80);
  if (input.about !== undefined) set.about = input.about?.trim().slice(0, 500) || null;
  const [t] = await db.update(opsVolTeams).set(set).where(eq(opsVolTeams.id, teamId)).returning();
  return t;
}

export async function teamDetail(teamId: number) {
  const [team] = await db.select().from(opsVolTeams).where(eq(opsVolTeams.id, teamId)).limit(1);
  const members = await db
    .select({ runnerId: runners.id, handle: runners.handle, name: runners.fullName, nickname: runners.nickname, role: opsVolTeamMembers.role })
    .from(opsVolTeamMembers)
    .innerJoin(runners, eq(runners.id, opsVolTeamMembers.runnerId))
    .where(eq(opsVolTeamMembers.teamId, teamId))
    .orderBy(sql`case ${opsVolTeamMembers.role} when 'leader' then 0 else 1 end`, asc(runners.fullName));
  const evs = await db
    .select({ id: events.id, slug: events.slug, title: events.title, startsAt: events.startsAt, orgName: events.orgName })
    .from(opsEventTeams)
    .innerJoin(events, eq(events.id, opsEventTeams.eventId))
    .where(eq(opsEventTeams.teamId, teamId))
    .orderBy(desc(events.startsAt));
  const counts = evs.length
    ? await db
        .select({ eventId: opsVolunteers.eventId, status: opsVolunteers.status, n: sql<number>`count(*)::int` })
        .from(opsVolunteers)
        .where(and(eq(opsVolunteers.teamId, teamId), inArray(opsVolunteers.eventId, evs.map((e) => e.id))))
        .groupBy(opsVolunteers.eventId, opsVolunteers.status)
    : [];
  const n = (eventId: number, status: string) => counts.find((c) => c.eventId === eventId && c.status === status)?.n ?? 0;
  return { team, members, events: evs.map((e) => ({ ...e, pending: n(e.id, "pending"), confirmed: n(e.id, "confirmed") })) };
}

export async function addMember(teamId: number, handle: string, role: TeamRole) {
  const [r] = await db.select({ id: runners.id }).from(runners).where(sql`lower(${runners.handle}) = ${handle.trim().replace(/^@/, "").toLowerCase()}`).limit(1);
  if (!r) throw new ApiError(404, "not_found", "ไม่พบนักวิ่งชื่อผู้ใช้นี้");
  await db
    .insert(opsVolTeamMembers)
    .values({ teamId, runnerId: r.id, role })
    .onConflictDoUpdate({ target: [opsVolTeamMembers.teamId, opsVolTeamMembers.runnerId], set: { role } });
}

export async function removeMember(teamId: number, runnerId: number) {
  const leaders = await db.select({ id: opsVolTeamMembers.runnerId }).from(opsVolTeamMembers).where(and(eq(opsVolTeamMembers.teamId, teamId), eq(opsVolTeamMembers.role, "leader")));
  if (leaders.length === 1 && leaders[0].id === runnerId) throw new ApiError(409, "last_leader", "ทีมต้องมีหัวหน้าอย่างน้อย 1 คน");
  await db.delete(opsVolTeamMembers).where(and(eq(opsVolTeamMembers.teamId, teamId), eq(opsVolTeamMembers.runnerId, runnerId)));
}

// ---------- ผูกงาน ----------
const AB = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
export async function setTeamInvite(e: EventRow, enable: boolean): Promise<string | null> {
  let code: string | null = null;
  if (enable) {
    if (e.opsTeamInvite) return e.opsTeamInvite;
    for (;;) {
      code = Array.from(randomBytes(6), (x) => AB[x % AB.length]).join("");
      const [dup] = await db.select({ id: events.id }).from(events).where(eq(events.opsTeamInvite, code)).limit(1);
      if (!dup) break;
    }
  }
  await db.update(events).set({ opsTeamInvite: code }).where(eq(events.id, e.id));
  return code;
}

export async function linkByCode(teamId: number, code: string, by: RunnerRow) {
  const c = code.trim().toUpperCase();
  const [e] = c.length === 6 ? await db.select().from(events).where(eq(events.opsTeamInvite, c)).limit(1) : [];
  if (!e || !e.opsEnabledAt) throw new ApiError(404, "bad_code", "รหัสเชิญไม่ถูกต้อง หรือผู้จัดยกเลิกรหัสแล้ว ขอรหัสใหม่จากผู้จัด");
  await db.insert(opsEventTeams).values({ eventId: e.id, teamId, linkedBy: by.id }).onConflictDoNothing();
  return { id: e.id, title: e.title, startsAt: e.startsAt };
}

// ยกเลิกผูก: ใบสมัครที่ทีมดูแลยังอยู่ (คนที่ลงจุดแล้วยังเป็นทีมงานในงาน) แต่ทีมเข้าถึงงานไม่ได้อีก
export async function unlinkTeam(eventId: number, teamId: number) {
  await db.delete(opsEventTeams).where(and(eq(opsEventTeams.eventId, eventId), eq(opsEventTeams.teamId, teamId)));
}

export async function eventTeams(eventId: number) {
  return db
    .select({ id: opsVolTeams.id, name: opsVolTeams.name, about: opsVolTeams.about, linkedAt: opsEventTeams.createdAt })
    .from(opsEventTeams)
    .innerJoin(opsVolTeams, eq(opsVolTeams.id, opsEventTeams.teamId))
    .where(eq(opsEventTeams.eventId, eventId))
    .orderBy(asc(opsEventTeams.id));
}

// ทีมที่ผูกกับงานนี้ + ผู้ใช้อยู่ในทีม → โหลดงานให้ทีม (ไม่ผ่านสิทธิ์ผู้จัด)
export async function loadTeamEvent(teamId: number, eventId: number, runner: RunnerRow) {
  const { team, role } = await requireTeam(teamId, runner);
  const [link] = await db.select({ id: opsEventTeams.id }).from(opsEventTeams).where(and(eq(opsEventTeams.eventId, eventId), eq(opsEventTeams.teamId, teamId))).limit(1);
  const [event] = link ? await db.select().from(events).where(eq(events.id, eventId)).limit(1) : [];
  if (!event || !event.opsEnabledAt) throw new ApiError(404, "not_found", "ทีมนี้ไม่ได้ผูกกับงานนี้");
  return { team, role, event };
}

export async function isTeamMemberOf(teamId: number | null | undefined, runnerId: number | undefined) {
  return Boolean(teamId && (await teamRole(teamId, runnerId)));
}

export async function teamNames(ids: number[]) {
  if (!ids.length) return new Map<number, string>();
  const rows = await db.select({ id: opsVolTeams.id, name: opsVolTeams.name }).from(opsVolTeams).where(inArray(opsVolTeams.id, ids));
  return new Map(rows.map((r) => [r.id, r.name]));
}

// จุดที่ทีมเห็นได้ = จุดที่เปิดรับอาสาของงาน (ทีมจัดคนลงจุดเหล่านี้)
export async function teamStations(eventId: number) {
  return db.select({ id: opsStations.id, code: opsStations.code, name: opsStations.name, needCount: opsStations.needCount, openVolunteer: opsStations.openVolunteer }).from(opsStations).where(and(eq(opsStations.eventId, eventId), eq(opsStations.openVolunteer, true)));
}
