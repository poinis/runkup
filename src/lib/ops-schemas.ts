import { z } from "zod";
import { KIND_KEYS } from "./ops-stations";

const hhmm = z
  .string()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, "เวลาต้องเป็น HH:MM")
  .nullable();
const opt = <T extends z.ZodTypeAny>(s: T) => s.optional();

export const stationBase = {
  kind: z.enum(KIND_KEYS as [string, ...string[]]),
  team: opt(z.string().trim().min(1).max(30)),
  code: opt(z.string().trim().max(10).nullable()),
  name: opt(z.string().trim().max(120)),
  lng: z.number().min(-180).max(180),
  lat: z.number().min(-90).max(90),
  distanceId: opt(z.number().int().nullable()),
  kmMark: opt(z.number().min(0).max(500).nullable()),
  radiusM: opt(z.number().int().min(10).max(5000).nullable()),
  shiftStart: opt(hhmm),
  shiftEnd: opt(hhmm),
  needCount: opt(z.number().int().min(0).max(500)),
  sector: opt(z.string().trim().max(40).nullable()),
  note: opt(z.string().trim().max(500).nullable()),
  openVolunteer: opt(z.boolean()),
};

export const stationCreateSchema = z.object(stationBase);
export const stationPatchSchema = z.object({ ...stationBase, kind: stationBase.kind.optional(), lng: stationBase.lng.optional(), lat: stationBase.lat.optional() });
export const waterSchema = z.object({ distanceId: z.number().int(), stepKm: z.number().min(0.5).max(20) });

export const crewSchema = z.object({
  name: z.string().trim().min(1).max(120),
  rank: z.string().trim().max(60).nullable().optional(),
  unit: z.string().trim().max(120).nullable().optional(),
  phone: z.string().trim().max(30).nullable().optional(),
  team: z.string().min(1).max(30),
  role: z.enum(["staff", "lead"]).optional(),
  note: z.string().trim().max(500).nullable().optional(),
  stationId: z.number().int().nullable().optional(),
});
