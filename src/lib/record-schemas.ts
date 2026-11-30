import { z } from "zod";
import { isoDateSchema } from "./validation";

const nullableInt = (max: number) => z.number().int().min(0).max(max).nullable().optional();

export const selfRecordSchema = z.object({
  eventTitle: z.string().trim().min(2).max(120),
  date: isoDateSchema,
  distanceM: z.number().int().min(100).max(1_000_000),
  finishTimeSec: nullableInt(200 * 3600),
  rank: nullableInt(1_000_000),
  note: z.string().trim().max(500).nullable().optional(),
});

export const selfRecordPatchSchema = selfRecordSchema.partial();
