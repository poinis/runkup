import { and, desc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { ApiError } from "@/lib/api";
import { decryptField, encryptField } from "@/lib/crypto";
import {
  RUN_TYPES,
  stravaDeauthorize,
  stravaExchangeCode,
  stravaGetActivity,
  stravaGetTrack,
  stravaListActivities,
  stravaRefresh,
  type StravaActivitySummary,
  type StravaTokens,
} from "@/lib/strava";
import { summarizePoints } from "@/lib/track";
import type { ActivityRow } from "./activities";

const { stravaLinks, activities } = schema;

export type StravaLinkRow = typeof stravaLinks.$inferSelect;
export const STRAVA_STATE_COOKIE = "rk_strava_state";
const INITIAL_SYNC_DAYS = 30;
const MAX_IMPORT_PER_SYNC = 30; // กัน rate limit (streams 1 call/กิจกรรม)

export function toStravaDto(l: StravaLinkRow | undefined) {
  return l ? { linked: true as const, athleteId: l.athleteId, lastSyncAt: l.lastSyncAt, since: l.createdAt } : { linked: false as const };
}

export async function stravaLinkOf(runnerId: number): Promise<StravaLinkRow | undefined> {
  const rows = await db.select().from(stravaLinks).where(eq(stravaLinks.runnerId, runnerId)).limit(1);
  return rows[0];
}

export async function stravaLinkByAthlete(athleteId: string): Promise<StravaLinkRow | undefined> {
  const rows = await db.select().from(stravaLinks).where(eq(stravaLinks.athleteId, athleteId)).limit(1);
  return rows[0];
}

async function saveTokens(runnerId: number, t: StravaTokens): Promise<StravaLinkRow> {
  const values = {
    runnerId,
    athleteId: t.athleteId,
    accessTokenEnc: encryptField(t.accessToken),
    refreshTokenEnc: encryptField(t.refreshToken),
    expiresAt: t.expiresAt,
    scope: t.scope,
  };
  const [row] = await db
    .insert(stravaLinks)
    .values(values)
    .onConflictDoUpdate({ target: stravaLinks.runnerId, set: values })
    .returning();
  return row;
}

// ผูก Strava จาก code ที่ callback ได้มา (Strava หนึ่งบัญชีผูกได้กับ Runner เดียว)
export async function linkStrava(runnerId: number, code: string, scope: string): Promise<StravaLinkRow> {
  if (!scope.includes("activity:read")) throw new ApiError(400, "strava_scope", "ต้องอนุญาตให้อ่านกิจกรรม (activity:read_all) ถึงจะซิงก์ได้");
  const t = await stravaExchangeCode(code, scope);
  const owner = await stravaLinkByAthlete(t.athleteId);
  if (owner && owner.runnerId !== runnerId) throw new ApiError(409, "strava_taken", "บัญชี Strava นี้ผูกกับ Runner อื่นแล้ว");
  return saveTokens(runnerId, t);
}

export async function unlinkStrava(runnerId: number): Promise<void> {
  const link = await stravaLinkOf(runnerId);
  if (!link) return;
  await stravaDeauthorize(decryptField(link.accessTokenEnc));
  await db.delete(stravaLinks).where(eq(stravaLinks.id, link.id));
}

// token ยังใช้ได้ไหม ไม่งั้น refresh (Strava token อายุ 6 ชม.)
async function freshAccessToken(link: StravaLinkRow): Promise<string> {
  if (link.expiresAt.getTime() - Date.now() > 60_000) return decryptField(link.accessTokenEnc);
  const t = await stravaRefresh(decryptField(link.refreshTokenEnc), link.athleteId, link.scope);
  await saveTokens(link.runnerId, t);
  return t.accessToken;
}

async function findImported(stravaId: string): Promise<ActivityRow | undefined> {
  const rows = await db.select().from(activities).where(and(eq(activities.externalSource, "strava"), eq(activities.externalId, stravaId))).limit(1);
  return rows[0];
}

// นำเข้ากิจกรรม Strava หนึ่งรายการ (เฉพาะวิ่ง/เดิน) → Activity; ซ้ำ = ข้าม (คืน undefined)
export async function importStravaActivity(link: StravaLinkRow, accessToken: string, s: StravaActivitySummary): Promise<ActivityRow | undefined> {
  if (!RUN_TYPES.has(s.type)) return undefined;
  if (await findImported(s.id)) return undefined;
  const points = await stravaGetTrack(accessToken, s.id, s.startDate);
  let coordinates: [number, number][] = [];
  let splits: { km: number; sec: number; partialM?: number }[] = [];
  if (points.length > 1) {
    try {
      const sum = summarizePoints(points);
      coordinates = sum.coordinates;
      splits = sum.splits;
    } catch {
      /* ไม่มี GPS พอ → เก็บเฉพาะตัวเลขสรุป */
    }
  }
  const [row] = await db
    .insert(activities)
    .values({
      runnerId: link.runnerId,
      title: s.name,
      source: "strava",
      visibility: s.private ? "private" : "public",
      startedAt: s.startDate,
      distanceM: s.distanceM,
      movingTimeSec: s.movingTimeSec || s.elapsedTimeSec || 1,
      elapsedTimeSec: s.elapsedTimeSec,
      elevationGainM: s.elevationGainM,
      avgHr: s.avgHr,
      maxHr: s.maxHr,
      calories: s.calories,
      device: s.device ?? "Strava",
      externalSource: "strava",
      externalId: s.id,
      coordinates,
      splits,
    })
    .onConflictDoNothing()
    .returning();
  return row;
}

// ซิงก์กิจกรรมใหม่ตั้งแต่ครั้งล่าสุด (ครั้งแรก = ย้อนหลัง 30 วัน) คืนจำนวนที่นำเข้า
export async function syncStrava(link: StravaLinkRow): Promise<{ imported: number; skipped: number }> {
  const accessToken = await freshAccessToken(link);
  const since = link.lastSyncAt ?? new Date(Date.now() - INITIAL_SYNC_DAYS * 86400_000);
  const list = await stravaListActivities(accessToken, Math.floor(since.getTime() / 1000) - 1);
  // นำเข้าเก่า → ใหม่ เพื่อให้ lastSyncAt ขยับได้แม้ค้างกลางทาง
  list.sort((a, b) => a.startDate.getTime() - b.startDate.getTime());
  let imported = 0;
  let skipped = 0;
  let cursor = since;
  for (const s of list.slice(0, MAX_IMPORT_PER_SYNC)) {
    const row = await importStravaActivity(link, accessToken, s);
    if (row) imported++;
    else skipped++;
    if (s.startDate > cursor) cursor = s.startDate;
  }
  await db.update(stravaLinks).set({ lastSyncAt: cursor }).where(eq(stravaLinks.id, link.id));
  return { imported, skipped };
}

// Webhook event จาก Strava: create → นำเข้า, update → เปลี่ยนชื่อ/ความเป็นส่วนตัว, delete → ลบ, athlete deauthorize → ถอด
export type StravaEvent = {
  object_type: "activity" | "athlete";
  aspect_type: "create" | "update" | "delete";
  object_id: number;
  owner_id: number;
  updates?: { title?: string; type?: string; private?: "true" | "false"; authorized?: "false" };
};

export async function handleStravaEvent(ev: StravaEvent): Promise<string> {
  const link = await stravaLinkByAthlete(String(ev.owner_id));
  if (!link) return "no-link";
  if (ev.object_type === "athlete") {
    if (ev.updates?.authorized === "false") {
      await db.delete(stravaLinks).where(eq(stravaLinks.id, link.id));
      return "unlinked";
    }
    return "ignored";
  }
  const stravaId = String(ev.object_id);
  if (ev.aspect_type === "delete") {
    await db.delete(activities).where(and(eq(activities.externalSource, "strava"), eq(activities.externalId, stravaId)));
    return "deleted";
  }
  if (ev.aspect_type === "update") {
    const patch: Partial<typeof activities.$inferInsert> = { updatedAt: new Date() };
    if (ev.updates?.title) patch.title = ev.updates.title;
    if (ev.updates?.private) patch.visibility = ev.updates.private === "true" ? "private" : "public";
    await db.update(activities).set(patch).where(and(eq(activities.externalSource, "strava"), eq(activities.externalId, stravaId)));
    return "updated";
  }
  // create
  const accessToken = await freshAccessToken(link);
  const s = await stravaGetActivity(accessToken, stravaId);
  if (!s) return "not-found";
  const row = await importStravaActivity(link, accessToken, s);
  return row ? "imported" : "skipped";
}

export async function latestStravaImports(runnerId: number, limit = 5): Promise<ActivityRow[]> {
  return db
    .select()
    .from(activities)
    .where(and(eq(activities.runnerId, runnerId), eq(activities.externalSource, "strava")))
    .orderBy(desc(activities.startedAt))
    .limit(limit);
}
