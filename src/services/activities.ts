import { and, desc, eq, gte, inArray, lt, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { ApiError } from "@/lib/api";
import { defaultTitle, parseTrackFile } from "@/lib/track";
import { deleteFile, fileUrl, saveImage } from "@/lib/uploads";

const { activities } = schema;

export type ActivityRow = typeof activities.$inferSelect;

// การซ้อม (Activity) — แยกจากผลแข่ง: ไม่นับ PB, เจ้าของแก้/ลบได้เอง
export function toActivityDto(a: ActivityRow, opts: { withTrack?: boolean } = {}) {
  return {
    id: a.id,
    runnerId: a.runnerId,
    title: a.title,
    source: a.source,
    visibility: a.visibility,
    startedAt: a.startedAt,
    distanceM: a.distanceM,
    movingTimeSec: a.movingTimeSec,
    elapsedTimeSec: a.elapsedTimeSec,
    paceSecPerKm: a.distanceM > 0 ? Math.round(a.movingTimeSec / (a.distanceM / 1000)) : null,
    elevationGainM: a.elevationGainM,
    avgHr: a.avgHr,
    maxHr: a.maxHr,
    calories: a.calories,
    device: a.device,
    note: a.note,
    photoUrls: a.photoPaths.map(fileUrl),
    hasTrack: a.coordinates.length > 1,
    coordinates: opts.withTrack ? a.coordinates : undefined,
    splits: opts.withTrack ? a.splits : undefined,
    createdAt: a.createdAt,
  };
}

export type ManualActivityInput = {
  title: string;
  startedAt: Date;
  distanceM: number;
  movingTimeSec: number;
  note?: string | null;
  visibility?: "public" | "private";
};

// กิจกรรมที่มาจากที่อื่น (เช่น Strava): คีย์กันซ้ำ external_source + external_id (unique ทั้งระบบ)
export type ExternalRef = { source: string; id: string };

export async function createManualActivity(runnerId: number, input: ManualActivityInput, external?: ExternalRef): Promise<ActivityRow> {
  const [row] = await db
    .insert(activities)
    .values({
      runnerId,
      title: input.title,
      source: external?.source ?? "manual",
      externalSource: external?.source ?? null,
      externalId: external?.id ?? null,
      visibility: input.visibility ?? "public",
      startedAt: input.startedAt,
      distanceM: input.distanceM,
      movingTimeSec: input.movingTimeSec,
      elapsedTimeSec: input.movingTimeSec,
      note: input.note ?? null,
    })
    .onConflictDoNothing()
    .returning();
  if (!row) throw new ApiError(409, "duplicate", "นำเข้ากิจกรรมนี้ไปแล้ว");
  return row;
}

// สร้างจากไฟล์นาฬิกา: อ่าน GPX/TCX/FIT แล้วเก็บสรุป + เส้นทาง (ไม่เก็บไฟล์ต้นฉบับ)
export async function createActivityFromFile(
  runnerId: number,
  file: File,
  extra: { title?: string | null; note?: string | null; visibility?: "public" | "private"; external?: ExternalRef },
): Promise<ActivityRow> {
  const buf = Buffer.from(await file.arrayBuffer());
  const s = await parseTrackFile(file.name || "track", buf);
  if (s.distanceM < 100) throw new ApiError(400, "bad_request", "ระยะในไฟล์สั้นกว่า 100 เมตร");
  const [row] = await db
    .insert(activities)
    .values({
      runnerId,
      title: (extra.title ?? "").trim() || s.name || defaultTitle(s.startedAt),
      source: extra.external?.source ?? s.source,
      externalSource: extra.external?.source ?? null,
      externalId: extra.external?.id ?? null,
      visibility: extra.visibility ?? "public",
      startedAt: s.startedAt,
      distanceM: s.distanceM,
      movingTimeSec: s.movingTimeSec,
      elapsedTimeSec: s.elapsedTimeSec,
      elevationGainM: s.elevationGainM,
      avgHr: s.avgHr,
      maxHr: s.maxHr,
      calories: s.calories,
      device: s.device,
      coordinates: s.coordinates,
      splits: s.splits,
      note: extra.note ?? null,
    })
    .onConflictDoNothing()
    .returning();
  if (!row) throw new ApiError(409, "duplicate", "นำเข้ากิจกรรมนี้ไปแล้ว");
  return row;
}

// เช็กก่อนนำเข้า: external id ไหนมีอยู่แล้ว (ของฉัน = ข้ามได้, ของบัญชีอื่น = นำเข้าไม่ได้)
export async function externalIdsStatus(runnerId: number, source: string, ids: string[]): Promise<{ mine: string[]; others: string[] }> {
  if (!ids.length) return { mine: [], others: [] };
  const rows = await db
    .select({ id: activities.externalId, runnerId: activities.runnerId })
    .from(activities)
    .where(and(eq(activities.externalSource, source), inArray(activities.externalId, ids)));
  return {
    mine: rows.filter((r) => r.runnerId === runnerId).map((r) => r.id!),
    others: rows.filter((r) => r.runnerId !== runnerId).map((r) => r.id!),
  };
}

export async function getActivity(id: number): Promise<ActivityRow | undefined> {
  const rows = await db.select().from(activities).where(eq(activities.id, id)).limit(1);
  return rows[0];
}

export async function ownActivity(runnerId: number, id: number): Promise<ActivityRow> {
  const a = await getActivity(id);
  if (!a) throw new ApiError(404, "not_found", "ไม่พบการซ้อมนี้");
  if (a.runnerId !== runnerId) throw new ApiError(403, "forbidden", "แก้ไขได้เฉพาะเจ้าของ");
  return a;
}

export function canViewActivity(a: ActivityRow, viewerId: number | null, ownerProfileHidden: boolean): boolean {
  if (viewerId === a.runnerId) return true;
  return a.visibility === "public" && !ownerProfileHidden;
}

export async function updateActivity(a: ActivityRow, patch: { title?: string; note?: string | null; visibility?: "public" | "private" }): Promise<ActivityRow> {
  const [row] = await db
    .update(activities)
    .set({ ...patch, updatedAt: new Date() })
    .where(eq(activities.id, a.id))
    .returning();
  return row;
}

export async function deleteActivity(a: ActivityRow): Promise<void> {
  await db.delete(activities).where(eq(activities.id, a.id));
  await Promise.all(a.photoPaths.map((p) => deleteFile(p)));
}

export const MAX_ACTIVITY_PHOTOS = 6;

export async function addActivityPhoto(a: ActivityRow, file: File): Promise<ActivityRow> {
  if (a.photoPaths.length >= MAX_ACTIVITY_PHOTOS) throw new ApiError(400, "bad_request", `ใส่รูปได้สูงสุด ${MAX_ACTIVITY_PHOTOS} รูป`);
  const rel = await saveImage(file, `activities/${a.runnerId}`);
  const [row] = await db
    .update(activities)
    .set({ photoPaths: [...a.photoPaths, rel], updatedAt: new Date() })
    .where(eq(activities.id, a.id))
    .returning();
  return row;
}

export async function removeActivityPhoto(a: ActivityRow, url: string): Promise<ActivityRow> {
  const rel = url.replace(/^\/api\/v1\/files\//, "");
  if (!a.photoPaths.includes(rel)) throw new ApiError(404, "not_found", "ไม่พบรูปนี้");
  const [row] = await db
    .update(activities)
    .set({ photoPaths: a.photoPaths.filter((p) => p !== rel), updatedAt: new Date() })
    .where(eq(activities.id, a.id))
    .returning();
  await deleteFile(rel);
  return row;
}

export async function listActivities(runnerId: number, opts: { publicOnly?: boolean; limit?: number; offset?: number } = {}): Promise<ActivityRow[]> {
  const where = opts.publicOnly ? and(eq(activities.runnerId, runnerId), eq(activities.visibility, "public")) : eq(activities.runnerId, runnerId);
  return db
    .select()
    .from(activities)
    .where(where)
    .orderBy(desc(activities.startedAt), desc(activities.id))
    .limit(Math.min(opts.limit ?? 50, 200))
    .offset(opts.offset ?? 0);
}

// วันที่ไทย YYYY-MM-DD ของ instant หนึ่ง
function bkkDate(d: Date): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Bangkok", year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
}

// สรุป 7 วันล่าสุด (จันทร์–อาทิตย์ของสัปดาห์นี้ตามเวลาไทย) สำหรับแถบกราฟบนโปรไฟล์
export type WeekStats = { weekStart: string; days: { date: string; distanceM: number; count: number }[]; totalM: number; count: number; movingSec: number };

export async function weekStats(runnerId: number, publicOnly: boolean, now = new Date()): Promise<WeekStats> {
  // หาวันจันทร์ของสัปดาห์นี้ (เวลาไทย)
  const todayStr = bkkDate(now);
  const todayStart = new Date(`${todayStr}T00:00:00+07:00`);
  const dowMon0 = (new Date(`${todayStr}T12:00:00+07:00`).getUTCDay() + 6) % 7; // จันทร์=0 (เที่ยงไทย = 05:00 UTC วันเดียวกัน)
  const monday = new Date(todayStart.getTime() - dowMon0 * 86400000);
  const nextMonday = new Date(monday.getTime() + 7 * 86400000);
  const where = publicOnly
    ? and(eq(activities.runnerId, runnerId), eq(activities.visibility, "public"), gte(activities.startedAt, monday), lt(activities.startedAt, nextMonday))
    : and(eq(activities.runnerId, runnerId), gte(activities.startedAt, monday), lt(activities.startedAt, nextMonday));
  const rows = await db.select({ startedAt: activities.startedAt, distanceM: activities.distanceM, movingTimeSec: activities.movingTimeSec }).from(activities).where(where);
  const days = Array.from({ length: 7 }, (_, i) => ({ date: bkkDate(new Date(monday.getTime() + i * 86400000 + 12 * 3600000)), distanceM: 0, count: 0 }));
  let movingSec = 0;
  for (const r of rows) {
    const d = days.find((x) => x.date === bkkDate(r.startedAt));
    if (!d) continue;
    d.distanceM += r.distanceM;
    d.count += 1;
    movingSec += r.movingTimeSec;
  }
  return { weekStart: days[0].date, days, totalM: days.reduce((s, d) => s + d.distanceM, 0), count: rows.length, movingSec };
}

// สถิติรวมการซ้อมทั้งหมด (ใช้บนโปรไฟล์)
export async function activityTotals(runnerId: number, publicOnly: boolean): Promise<{ count: number; totalM: number }> {
  const where = publicOnly ? and(eq(activities.runnerId, runnerId), eq(activities.visibility, "public")) : eq(activities.runnerId, runnerId);
  const [r] = await db
    .select({ count: sql<number>`count(*)::int`, totalM: sql<number>`coalesce(sum(${activities.distanceM}),0)::int` })
    .from(activities)
    .where(where);
  return { count: r?.count ?? 0, totalM: r?.totalM ?? 0 };
}
