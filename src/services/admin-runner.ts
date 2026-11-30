import { and, count, desc, eq, inArray, max, sql, sum } from "drizzle-orm";
import { db, schema } from "@/db";
import type { RunnerRow } from "./runners";
import { toPrivateDto, toRunnerDto } from "./runners";

const { runnerPrivate, authIdentities, stravaLinks, registrations, events, distances, opsVolunteers, activities, runningRecords, sessions, follows, adminActions } = schema;

const mask = (v: string | null) => (v ? `${"•".repeat(Math.max(0, v.length - 4))}${v.slice(-4)}` : null);

// รายละเอียดนักวิ่งสำหรับ RunKup Admin — บันทึกการเปิดดูลง admin_actions (ข้อมูลส่วนตัว)
export async function adminRunnerDetail(admin: RunnerRow, target: RunnerRow) {
  const [priv] = await db.select().from(runnerPrivate).where(eq(runnerPrivate.runnerId, target.id)).limit(1);
  const p = toPrivateDto(priv);
  const [ids, strava, regs, vols, [act], [rec], [sess], [fol], [fing], audit] = await Promise.all([
    db.select().from(authIdentities).where(eq(authIdentities.runnerId, target.id)),
    db.select({ athleteId: stravaLinks.athleteId, createdAt: stravaLinks.createdAt }).from(stravaLinks).where(eq(stravaLinks.runnerId, target.id)).limit(1),
    db
      .select({ id: registrations.id, status: registrations.status, bib: registrations.bibNumber, total: registrations.totalAmount, shirt: registrations.shirtSize, createdAt: registrations.createdAt, checkedInAt: registrations.checkedInAt, eventId: events.id, slug: events.slug, title: events.title, type: events.type, startsAt: events.startsAt, distance: distances.label })
      .from(registrations)
      .innerJoin(events, eq(events.id, registrations.eventId))
      .leftJoin(distances, eq(distances.id, registrations.distanceId))
      .where(eq(registrations.runnerId, target.id))
      .orderBy(desc(events.startsAt)),
    db
      .select({ id: opsVolunteers.id, status: opsVolunteers.status, eventId: events.id, title: events.title, startsAt: events.startsAt })
      .from(opsVolunteers)
      .innerJoin(events, eq(events.id, opsVolunteers.eventId))
      .where(eq(opsVolunteers.runnerId, target.id))
      .orderBy(desc(events.startsAt)),
    db.select({ n: count(), km: sum(activities.distanceM), last: max(activities.startedAt) }).from(activities).where(eq(activities.runnerId, target.id)),
    db.select({ n: count() }).from(runningRecords).where(eq(runningRecords.runnerId, target.id)),
    db.select({ last: max(sessions.lastSeenAt), n: count() }).from(sessions).where(and(eq(sessions.runnerId, target.id), sql`${sessions.expiresAt} > now()`)),
    db.select({ n: count() }).from(follows).where(eq(follows.followeeId, target.id)),
    db.select({ n: count() }).from(follows).where(eq(follows.followerId, target.id)),
    db.select().from(adminActions).where(and(eq(adminActions.targetType, "runner"), eq(adminActions.targetId, target.id))).orderBy(desc(adminActions.createdAt)).limit(20),
  ]);
  await db.insert(adminActions).values({ adminId: admin.id, action: "view_runner", targetType: "runner", targetId: target.id });
  const line = ids.find((i) => i.provider === "line");
  return {
    runner: toRunnerDto(target),
    private: { ...p, nationalId: mask(p.nationalId), hasBank: Boolean(priv?.bankAccountEnc) },
    logins: ids.map((i) => ({ provider: i.provider, id: i.provider === "email" ? i.providerId : i.provider === "line" ? i.providerId : mask(i.providerId), since: i.createdAt, lastLoginAt: i.lastLoginAt })),
    line: line ? { userId: line.providerId, linkedAt: line.createdAt, lastLoginAt: line.lastLoginAt, profileAt: line.profileAt, ...(line.profile ?? {}) } : null,
    strava: strava[0] ?? null,
    registrations: regs,
    volunteering: vols,
    stats: {
      activities: Number(act?.n ?? 0),
      activityKm: Math.round(Number(act?.km ?? 0) / 100) / 10,
      lastActivity: act?.last ?? null,
      records: Number(rec?.n ?? 0),
      followers: Number(fol?.n ?? 0),
      following: Number(fing?.n ?? 0),
      lastSeen: sess?.last ?? null,
      activeSessions: Number(sess?.n ?? 0),
    },
    audit,
  };
}
export type AdminRunnerDetail = Awaited<ReturnType<typeof adminRunnerDetail>>;

// แถวรายการ: รูป/ชื่อ LINE ประกอบ (key = Runner ID แบบ RK-000123)
export async function lineSummaries(rkIds: string[]) {
  if (!rkIds.length) return new Map<string, { displayName?: string | null; pictureUrl?: string | null; friend?: boolean | null }>();
  const rows = await db
    .select({ rk: schema.runners.runnerId, profile: authIdentities.profile })
    .from(authIdentities)
    .innerJoin(schema.runners, eq(schema.runners.id, authIdentities.runnerId))
    .where(and(eq(authIdentities.provider, "line"), inArray(schema.runners.runnerId, rkIds)));
  return new Map(rows.map((r) => [r.rk, r.profile ?? {}]));
}
