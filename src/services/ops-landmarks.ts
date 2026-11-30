import { and, asc, eq } from "drizzle-orm";
import { z } from "zod";
import { db, schema } from "@/db";
import { ApiError } from "@/lib/api";
import { deleteFile, fileUrl, saveImage } from "@/lib/uploads";

const { opsLandmarks } = schema;
export type LandmarkRow = typeof opsLandmarks.$inferSelect;

const optText = (n: number) => z.string().trim().max(n).nullable().optional().transform((v) => (v ? v : v === undefined ? undefined : null));
export const landmarkSchema = z.object({
  name: z.string().trim().min(1, "ใส่ชื่อแลนด์มาร์ก").max(80),
  subtitle: optText(120),
  detail: optText(2000),
  icon: z.string().trim().min(1).max(8).optional(),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
  lng: z.number().min(-180).max(180),
  lat: z.number().min(-90).max(90),
  credit: optText(160),
  creditUrl: z.string().trim().max(300).regex(/^https?:\/\//, "ลิงก์เครดิตต้องขึ้นต้นด้วย http").nullable().optional().or(z.literal("").transform(() => null)),
  hold: z.number().int().min(2).max(60).optional(),
  play: z.boolean().optional(),
  sort: z.number().int().optional(),
});
export const landmarkPatchSchema = landmarkSchema.partial();
export type LandmarkInput = z.infer<typeof landmarkSchema>;

export const toLandmarkDto = (l: LandmarkRow) => ({
  id: l.id,
  name: l.name,
  subtitle: l.subtitle,
  detail: l.detail,
  icon: l.icon,
  color: l.color,
  lng: l.lng,
  lat: l.lat,
  photoUrl: l.photoPath ? fileUrl(l.photoPath) : null,
  credit: l.credit,
  creditUrl: l.creditUrl,
  hold: l.hold,
  play: l.play,
  sort: l.sort,
});
export type LandmarkDto = ReturnType<typeof toLandmarkDto>;

export async function listLandmarks(eventId: number): Promise<LandmarkDto[]> {
  const rows = await db.select().from(opsLandmarks).where(eq(opsLandmarks.eventId, eventId)).orderBy(asc(opsLandmarks.sort), asc(opsLandmarks.id));
  return rows.map(toLandmarkDto);
}

async function getLandmark(eventId: number, id: number): Promise<LandmarkRow> {
  const [l] = await db.select().from(opsLandmarks).where(and(eq(opsLandmarks.id, id), eq(opsLandmarks.eventId, eventId))).limit(1);
  if (!l) throw new ApiError(404, "not_found", "ไม่พบแลนด์มาร์ก");
  return l;
}

const round = (n: number) => Math.round(n * 1e6) / 1e6;

export async function createLandmark(eventId: number, input: LandmarkInput): Promise<LandmarkDto> {
  const [row] = await db
    .insert(opsLandmarks)
    .values({ eventId, ...input, color: input.color?.toLowerCase(), lng: round(input.lng), lat: round(input.lat), subtitle: input.subtitle ?? null, detail: input.detail ?? null, credit: input.credit ?? null, creditUrl: input.creditUrl ?? null })
    .returning();
  return toLandmarkDto(row);
}

export async function updateLandmark(eventId: number, id: number, patch: Partial<LandmarkInput>): Promise<LandmarkDto> {
  await getLandmark(eventId, id);
  const set = Object.fromEntries(Object.entries(patch).filter(([, v]) => v !== undefined)) as Partial<LandmarkInput>;
  if (set.lng != null) set.lng = round(set.lng);
  if (set.lat != null) set.lat = round(set.lat);
  if (set.color) set.color = set.color.toLowerCase();
  const [row] = await db.update(opsLandmarks).set(set).where(eq(opsLandmarks.id, id)).returning();
  return toLandmarkDto(row);
}

export async function deleteLandmark(eventId: number, id: number) {
  const l = await getLandmark(eventId, id);
  await db.delete(opsLandmarks).where(eq(opsLandmarks.id, id));
  if (l.photoPath) await deleteFile(l.photoPath);
}

export async function setLandmarkPhoto(eventId: number, id: number, file: File | null): Promise<LandmarkDto> {
  const l = await getLandmark(eventId, id);
  const rel = file ? await saveImage(file, `landmarks/${eventId}`) : null;
  const [row] = await db.update(opsLandmarks).set({ photoPath: rel }).where(eq(opsLandmarks.id, id)).returning();
  if (l.photoPath) await deleteFile(l.photoPath);
  return toLandmarkDto(row);
}

// ไฟล์ landmarks/<eventId>/<file>: สาธารณะเมื่อเป็นรูปของแลนด์มาร์กจริง
export async function isLandmarkPhoto(eventId: number, rel: string): Promise<boolean> {
  const [l] = await db.select({ id: opsLandmarks.id }).from(opsLandmarks).where(and(eq(opsLandmarks.eventId, eventId), eq(opsLandmarks.photoPath, rel))).limit(1);
  return Boolean(l);
}
