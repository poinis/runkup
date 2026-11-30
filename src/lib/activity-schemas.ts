import { z } from "zod";

// การซ้อมกรอกเอง: ระยะ 100 ม. – 300 กม., เวลา 1 วินาที – 48 ชม.
export const manualActivitySchema = z.object({
  title: z.string().trim().min(1).max(120),
  startedAt: z.coerce.date(),
  distanceM: z.number().int().min(100).max(300_000),
  movingTimeSec: z.number().int().min(1).max(48 * 3600),
  note: z.string().trim().max(500).nullable().optional(),
  visibility: z.enum(["public", "private"]).optional(),
});

export const activityPatchSchema = z.object({
  title: z.string().trim().min(1).max(120).optional(),
  note: z.string().trim().max(500).nullable().optional(),
  visibility: z.enum(["public", "private"]).optional(),
});
