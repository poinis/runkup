import { and, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { ApiError } from "@/lib/api";
import { deleteFile, fileUrl, saveImage } from "@/lib/uploads";
import type { RecordRow } from "./records";

const { runningRecords } = schema;

export type SelfRecordInput = {
  eventTitle: string;
  date: string;
  distanceM: number;
  finishTimeSec?: number | null;
  rank?: number | null;
  note?: string | null;
};

export async function createSelfRecord(runnerId: number, input: SelfRecordInput): Promise<RecordRow> {
  const [row] = await db
    .insert(runningRecords)
    .values({ runnerId, source: "self_reported", verified: false, ...input })
    .returning();
  return row;
}

// เฉพาะ self_reported ของเจ้าของเท่านั้น; record ที่ระบบยืนยันแก้/ลบไม่ได้ (คืน 404 เพื่อไม่เผยการมีอยู่)
export async function ownSelfRecord(runnerId: number, id: number): Promise<RecordRow> {
  const rows = await db
    .select()
    .from(runningRecords)
    .where(and(eq(runningRecords.id, id), eq(runningRecords.runnerId, runnerId), eq(runningRecords.source, "self_reported")))
    .limit(1);
  if (!rows[0]) throw new ApiError(404, "not_found", "ไม่พบประวัติ");
  return rows[0];
}

export async function updateSelfRecord(rec: RecordRow, patch: Partial<SelfRecordInput>): Promise<RecordRow> {
  const [row] = await db
    .update(runningRecords)
    .set({ ...patch, updatedAt: new Date() })
    .where(eq(runningRecords.id, rec.id))
    .returning();
  return row;
}

export async function deleteSelfRecord(rec: RecordRow): Promise<void> {
  await db.delete(runningRecords).where(eq(runningRecords.id, rec.id));
  await Promise.all(rec.photoPaths.map((p) => deleteFile(p.replace(/^\/api\/v1\/files\//, ""))));
}

export const MAX_PHOTOS = 6;

export async function addPhoto(rec: RecordRow, file: File): Promise<RecordRow> {
  if (rec.photoPaths.length >= MAX_PHOTOS) throw new ApiError(400, "too_many_photos", `ใส่รูปได้สูงสุด ${MAX_PHOTOS} รูป`);
  const rel = await saveImage(file, `records/${rec.id}`);
  const [row] = await db
    .update(runningRecords)
    .set({ photoPaths: [...rec.photoPaths, fileUrl(rel)], updatedAt: new Date() })
    .where(eq(runningRecords.id, rec.id))
    .returning();
  return row;
}

export async function removePhoto(rec: RecordRow, url: string): Promise<RecordRow> {
  if (!rec.photoPaths.includes(url)) throw new ApiError(404, "not_found", "ไม่พบรูป");
  const [row] = await db
    .update(runningRecords)
    .set({ photoPaths: rec.photoPaths.filter((p) => p !== url), updatedAt: new Date() })
    .where(eq(runningRecords.id, rec.id))
    .returning();
  await deleteFile(url.replace(/^\/api\/v1\/files\//, ""));
  return row;
}
