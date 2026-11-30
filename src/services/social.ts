import { and, desc, eq, inArray, or, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { ApiError } from "@/lib/api";
import { fileUrl } from "@/lib/uploads";
import type { ActivityRow } from "./activities";

const { follows, kudos, activities, runners, comments } = schema;

// ---------- ติดตาม ----------
export async function follow(followerId: number, followeeId: number): Promise<void> {
  if (followerId === followeeId) throw new ApiError(400, "bad_request", "ติดตามตัวเองไม่ได้");
  await db.insert(follows).values({ followerId, followeeId }).onConflictDoNothing();
}

export async function unfollow(followerId: number, followeeId: number): Promise<void> {
  await db.delete(follows).where(and(eq(follows.followerId, followerId), eq(follows.followeeId, followeeId)));
}

export async function isFollowing(followerId: number | null | undefined, followeeId: number): Promise<boolean> {
  if (!followerId) return false;
  const rows = await db.select({ id: follows.id }).from(follows).where(and(eq(follows.followerId, followerId), eq(follows.followeeId, followeeId))).limit(1);
  return rows.length > 0;
}

export async function followCounts(runnerId: number): Promise<{ followers: number; following: number }> {
  const [[f], [g]] = await Promise.all([
    db.select({ n: sql<number>`count(*)::int` }).from(follows).where(eq(follows.followeeId, runnerId)),
    db.select({ n: sql<number>`count(*)::int` }).from(follows).where(eq(follows.followerId, runnerId)),
  ]);
  return { followers: f?.n ?? 0, following: g?.n ?? 0 };
}

export type RunnerLite = { id: number; handle: string; nickname: string; runnerId: string; avatarUrl: string | null; province: string };
const lite = (r: { id: number; handle: string; nickname: string; runnerId: string; avatarPath: string | null; province: string }): RunnerLite => ({
  id: r.id,
  handle: r.handle,
  nickname: r.nickname,
  runnerId: r.runnerId,
  avatarUrl: r.avatarPath ? fileUrl(r.avatarPath) : null,
  province: r.province,
});
const liteCols = { id: runners.id, handle: runners.handle, nickname: runners.nickname, runnerId: runners.runnerId, avatarPath: runners.avatarPath, province: runners.province };

export async function listFollowers(runnerId: number, limit = 50): Promise<RunnerLite[]> {
  const rows = await db.select(liteCols).from(follows).innerJoin(runners, eq(runners.id, follows.followerId)).where(eq(follows.followeeId, runnerId)).orderBy(desc(follows.createdAt)).limit(limit);
  return rows.map(lite);
}

export async function listFollowing(runnerId: number, limit = 50): Promise<RunnerLite[]> {
  const rows = await db.select(liteCols).from(follows).innerJoin(runners, eq(runners.id, follows.followeeId)).where(eq(follows.followerId, runnerId)).orderBy(desc(follows.createdAt)).limit(limit);
  return rows.map(lite);
}

// ---------- ปรบมือ ----------
export async function giveKudos(activityId: number, runnerId: number): Promise<void> {
  await db.insert(kudos).values({ activityId, runnerId }).onConflictDoNothing();
}

export async function removeKudos(activityId: number, runnerId: number): Promise<void> {
  await db.delete(kudos).where(and(eq(kudos.activityId, activityId), eq(kudos.runnerId, runnerId)));
}

export type SocialInfo = { kudosCount: number; hasKudoed: boolean; commentCount: number };

// นับปรบมือหลายกิจกรรมทีเดียว (ใช้กับรายการ/ฟีด)
export async function kudosFor(activityIds: number[], viewerId: number | null | undefined): Promise<Map<number, SocialInfo>> {
  const map = new Map<number, SocialInfo>();
  if (!activityIds.length) return map;
  for (const id of activityIds) map.set(id, { kudosCount: 0, hasKudoed: false, commentCount: 0 });
  const counts = await db.select({ activityId: kudos.activityId, n: sql<number>`count(*)::int` }).from(kudos).where(inArray(kudos.activityId, activityIds)).groupBy(kudos.activityId);
  for (const c of counts) map.get(c.activityId)!.kudosCount = c.n;
  if (viewerId) {
    const mine = await db.select({ activityId: kudos.activityId }).from(kudos).where(and(inArray(kudos.activityId, activityIds), eq(kudos.runnerId, viewerId)));
    for (const k of mine) map.get(k.activityId)!.hasKudoed = true;
  }
  const cc = await db.select({ activityId: comments.activityId, n: sql<number>`count(*)::int` }).from(comments).where(inArray(comments.activityId, activityIds)).groupBy(comments.activityId);
  for (const c of cc) map.get(c.activityId)!.commentCount = c.n;
  return map;
}

export async function kudosRunners(activityId: number, limit = 12): Promise<RunnerLite[]> {
  const rows = await db.select(liteCols).from(kudos).innerJoin(runners, eq(runners.id, kudos.runnerId)).where(eq(kudos.activityId, activityId)).orderBy(desc(kudos.createdAt)).limit(limit);
  return rows.map(lite);
}

// ---------- ฟีด ----------
export type FeedItem = { activity: ActivityRow; runner: RunnerLite };

// การซ้อมของคนที่ติดตาม + ของตัวเอง (เฉพาะ public ของคนอื่น; ของตัวเองทั้งหมด) เรียงล่าสุดก่อน
export async function feed(viewerId: number, opts: { limit?: number; offset?: number } = {}): Promise<FeedItem[]> {
  const ids = (await db.select({ id: follows.followeeId }).from(follows).where(eq(follows.followerId, viewerId))).map((r) => r.id);
  const rows = await db
    .select({ activity: activities, runner: liteCols })
    .from(activities)
    .innerJoin(runners, eq(runners.id, activities.runnerId))
    .where(
      or(
        eq(activities.runnerId, viewerId),
        ids.length ? and(inArray(activities.runnerId, ids), eq(activities.visibility, "public"), eq(runners.profileHidden, false)) : sql`false`,
      ),
    )
    .orderBy(desc(activities.startedAt), desc(activities.id))
    .limit(Math.min(opts.limit ?? 30, 100))
    .offset(opts.offset ?? 0);
  return rows.map((r) => ({ activity: r.activity, runner: lite(r.runner) }));
}

// ---------- ความเห็น ----------
const { inbox, runningRecords, registrations, events } = schema;

export type CommentDto = { id: number; body: string; createdAt: Date; runner: RunnerLite };

export async function addComment(activityId: number, runnerId: number, body: string): Promise<CommentDto> {
  const text = body.trim();
  if (!text) throw new ApiError(400, "bad_request", "พิมพ์ความเห็นก่อน");
  if (text.length > 500) throw new ApiError(400, "bad_request", "ความเห็นยาวเกิน 500 ตัวอักษร");
  const [row] = await db.insert(comments).values({ activityId, runnerId, body: text }).returning();
  const [r] = await db.select(liteCols).from(runners).where(eq(runners.id, runnerId)).limit(1);
  return { id: row.id, body: row.body, createdAt: row.createdAt, runner: lite(r) };
}

// ลบได้ทั้งเจ้าของความเห็นและเจ้าของการซ้อม
export async function deleteComment(commentId: number, runnerId: number): Promise<void> {
  const rows = await db
    .select({ id: comments.id, author: comments.runnerId, owner: activities.runnerId })
    .from(comments)
    .innerJoin(activities, eq(activities.id, comments.activityId))
    .where(eq(comments.id, commentId))
    .limit(1);
  const c = rows[0];
  if (!c) throw new ApiError(404, "not_found", "ไม่พบความเห็น");
  if (c.author !== runnerId && c.owner !== runnerId) throw new ApiError(403, "forbidden", "ลบได้เฉพาะเจ้าของความเห็นหรือเจ้าของการซ้อม");
  await db.delete(comments).where(eq(comments.id, commentId));
}

export async function listComments(activityId: number, limit = 100): Promise<CommentDto[]> {
  const rows = await db
    .select({ id: comments.id, body: comments.body, createdAt: comments.createdAt, runner: liteCols })
    .from(comments)
    .innerJoin(runners, eq(runners.id, comments.runnerId))
    .where(eq(comments.activityId, activityId))
    .orderBy(comments.createdAt)
    .limit(limit);
  return rows.map((r) => ({ id: r.id, body: r.body, createdAt: r.createdAt, runner: lite(r.runner) }));
}

// ---------- กล่องแจ้งเตือน (กระดิ่ง) ----------
export type InboxType = "follow" | "kudos" | "comment";

// ไม่แจ้งตัวเอง; ปรบมือ/ติดตามซ้ำจากคนเดิมที่ยังไม่ได้อ่านไม่สร้างซ้ำ
export async function pushInbox(input: { runnerId: number; type: InboxType; actorId: number; activityId?: number | null; commentId?: number | null }): Promise<void> {
  if (input.runnerId === input.actorId) return;
  if (input.type !== "comment") {
    const dup = await db
      .select({ id: inbox.id })
      .from(inbox)
      .where(
        and(
          eq(inbox.runnerId, input.runnerId),
          eq(inbox.actorId, input.actorId),
          eq(inbox.type, input.type),
          input.activityId ? eq(inbox.activityId, input.activityId) : sql`${inbox.activityId} is null`,
          sql`${inbox.readAt} is null`,
        ),
      )
      .limit(1);
    if (dup.length) return;
  }
  await db.insert(inbox).values({ runnerId: input.runnerId, type: input.type, actorId: input.actorId, activityId: input.activityId ?? null, commentId: input.commentId ?? null });
}

export type InboxItem = { id: number; type: InboxType; readAt: Date | null; createdAt: Date; actor: RunnerLite; activity: { id: number; title: string } | null; commentBody: string | null };

export async function listInbox(runnerId: number, limit = 50): Promise<InboxItem[]> {
  const rows = await db
    .select({ id: inbox.id, type: inbox.type, readAt: inbox.readAt, createdAt: inbox.createdAt, actor: liteCols, activityId: activities.id, activityTitle: activities.title, commentBody: comments.body })
    .from(inbox)
    .innerJoin(runners, eq(runners.id, inbox.actorId))
    .leftJoin(activities, eq(activities.id, inbox.activityId))
    .leftJoin(comments, eq(comments.id, inbox.commentId))
    .where(eq(inbox.runnerId, runnerId))
    .orderBy(desc(inbox.createdAt))
    .limit(limit);
  return rows.map((r) => ({
    id: r.id,
    type: r.type as InboxType,
    readAt: r.readAt,
    createdAt: r.createdAt,
    actor: lite(r.actor),
    activity: r.activityId ? { id: r.activityId, title: r.activityTitle ?? "" } : null,
    commentBody: r.commentBody ?? null,
  }));
}

export async function unreadCount(runnerId: number): Promise<number> {
  const [r] = await db.select({ n: sql<number>`count(*)::int` }).from(inbox).where(and(eq(inbox.runnerId, runnerId), sql`${inbox.readAt} is null`));
  return r?.n ?? 0;
}

export async function markInboxRead(runnerId: number): Promise<void> {
  await db.update(inbox).set({ readAt: new Date() }).where(and(eq(inbox.runnerId, runnerId), sql`${inbox.readAt} is null`));
}

// ---------- ค้นหานักวิ่ง ----------
export async function searchRunners(q: string, limit = 20): Promise<RunnerLite[]> {
  const term = q.trim().replace(/^@/, "");
  if (term.length < 1) return [];
  const like = `%${term.replace(/[%_]/g, "")}%`;
  const rows = await db
    .select(liteCols)
    .from(runners)
    .where(
      and(
        sql`${runners.deletedAt} is null`,
        eq(runners.profileHidden, false),
        or(sql`${runners.handle} ilike ${like}`, sql`${runners.nickname} ilike ${like}`, sql`${runners.fullName} ilike ${like}`, sql`${runners.runnerId} ilike ${like}`),
      ),
    )
    .orderBy(runners.nickname)
    .limit(limit);
  return rows.map(lite);
}

// ---------- ฟีดรวม: การซ้อม + ผลแข่ง (verified) + เข้าร่วมนัดวิ่ง ของคนที่ติดตาม ----------
export type FeedEntry =
  | { kind: "activity"; at: Date; activity: ActivityRow; runner: RunnerLite }
  | {
      kind: "record";
      at: Date;
      runner: RunnerLite;
      record: { id: number; eventId: number | null; eventTitle: string; date: string; distanceM: number; finishTimeSec: number | null; rank: number | null };
      eventSlug: string | null;
      bibNumber: string | null;
    }
  | {
      kind: "meetup";
      at: Date;
      runner: RunnerLite;
      event: { id: number; slug: string; title: string; startsAt: Date; locationName: string; province: string; distanceM: number | null };
      participantCount: number;
    };

export async function feedEntries(viewerId: number, opts: { limit?: number } = {}): Promise<FeedEntry[]> {
  const limit = Math.min(opts.limit ?? 30, 100);
  const ids = (await db.select({ id: follows.followeeId }).from(follows).where(eq(follows.followerId, viewerId))).map((r) => r.id);
  const acts = await feed(viewerId, { limit });
  const entries: FeedEntry[] = acts.map((a) => ({ kind: "activity", at: a.activity.startedAt, activity: a.activity, runner: a.runner }));
  if (ids.length) {
    // ผลแข่งที่ยืนยันแล้ว (30 วันล่าสุด)
    const since = new Date(Date.now() - 30 * 86400_000);
    const recs = await db
      .select({ rec: runningRecords, runner: liteCols, slug: events.slug, bib: registrations.bibNumber })
      .from(runningRecords)
      .innerJoin(runners, eq(runners.id, runningRecords.runnerId))
      .leftJoin(events, eq(events.id, runningRecords.eventId))
      .leftJoin(registrations, eq(registrations.id, runningRecords.registrationId))
      .where(and(inArray(runningRecords.runnerId, ids), eq(runningRecords.verified, true), eq(runners.profileHidden, false), sql`${runningRecords.createdAt} >= ${since}`))
      .orderBy(desc(runningRecords.createdAt))
      .limit(limit);
    for (const r of recs) {
      entries.push({
        kind: "record",
        at: r.rec.createdAt,
        runner: lite(r.runner),
        record: { id: r.rec.id, eventId: r.rec.eventId, eventTitle: r.rec.eventTitle, date: r.rec.date, distanceM: r.rec.distanceM, finishTimeSec: r.rec.finishTimeSec, rank: r.rec.rank },
        eventSlug: r.slug ?? null,
        bibNumber: r.bib ?? null,
      });
    }
    // เข้าร่วมนัดวิ่งที่ยังไม่ถึงวัน
    const joins = await db
      .select({ reg: registrations, runner: liteCols, event: events })
      .from(registrations)
      .innerJoin(runners, eq(runners.id, registrations.runnerId))
      .innerJoin(events, eq(events.id, registrations.eventId))
      .where(
        and(
          inArray(registrations.runnerId, ids),
          eq(registrations.status, "confirmed"),
          eq(events.type, "meetup"),
          eq(events.status, "published"),
          sql`${events.startsAt} > now()`,
          eq(runners.profileHidden, false),
        ),
      )
      .orderBy(desc(registrations.createdAt))
      .limit(limit);
    const counts = new Map<number, number>();
    for (const j of joins) {
      if (!counts.has(j.event.id)) {
        const [c] = await db.select({ n: sql<number>`count(*)::int` }).from(registrations).where(and(eq(registrations.eventId, j.event.id), eq(registrations.status, "confirmed")));
        counts.set(j.event.id, c?.n ?? 0);
      }
      entries.push({
        kind: "meetup",
        at: j.reg.createdAt,
        runner: lite(j.runner),
        event: { id: j.event.id, slug: j.event.slug, title: j.event.title, startsAt: j.event.startsAt, locationName: j.event.locationName, province: j.event.province, distanceM: j.event.distanceM },
        participantCount: counts.get(j.event.id) ?? 0,
      });
    }
  }
  entries.sort((a, b) => b.at.getTime() - a.at.getTime());
  return entries.slice(0, limit);
}
