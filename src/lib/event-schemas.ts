import { z } from "zod";

// zod schema ของ Event (ใช้ร่วมกันระหว่าง POST และ PATCH)
const isoDateTime = z.coerce.date();

export const eventBaseSchema = z.object({
  title: z.string().trim().min(2).max(120),
  description: z.string().trim().max(5000).optional(),
  startsAt: isoDateTime,
  endsAt: isoDateTime.nullable().optional(),
  locationName: z.string().trim().min(2).max(200),
  lat: z.number().min(-90).max(90).nullable().optional(),
  lng: z.number().min(-180).max(180).nullable().optional(),
  province: z.string().trim().min(2).max(60),
  distanceM: z.number().int().min(0).max(1_000_000).nullable().optional(),
  registrationOpensAt: isoDateTime,
  registrationClosesAt: isoDateTime,
});

export const virtualSchema = z.object({ targetDistanceM: z.number().int().min(100).max(10_000_000), cumulative: z.boolean().default(false) });

export const createEventSchema = eventBaseSchema
  .extend({ type: z.enum(["race", "meetup", "virtual"]), virtual: virtualSchema.optional() })
  .refine((v) => v.registrationOpensAt < v.registrationClosesAt, { message: "วันปิดรับต้องหลังวันเปิดรับ", path: ["registrationClosesAt"] });

export const organizerDetailsSchema = z.object({
  orgName: z.string().trim().min(2).max(120),
  bankName: z.string().trim().min(2).max(60),
  bankAccount: z.string().trim().regex(/^[0-9-]{6,20}$/, "เลขบัญชีไม่ถูกต้อง"),
  bankAccountName: z.string().trim().min(2).max(120),
  contactPhone: z.string().trim().regex(/^[0-9+\-() ]{8,20}$/, "เบอร์โทรไม่ถูกต้อง"),
});

export const PRIVATE_FIELD_KEYS = ["nationalId", "bloodType", "emergency"] as const;

export const updateEventSchema = eventBaseSchema.partial().extend({
  organizerDetails: organizerDetailsSchema.optional(),
  virtual: virtualSchema.optional(),
  requiredPrivateFields: z.array(z.enum(PRIVATE_FIELD_KEYS)).max(3).optional(),
  paymentWindowHours: z.number().int().min(1).max(168).optional(),
});

export const distancesSchema = z.object({
  distances: z
    .array(
      z.object({
        label: z.string().trim().min(1).max(30),
        distanceM: z.number().int().min(100).max(1_000_000),
        price: z.number().int().min(0).max(100_000),
        quota: z.number().int().min(1).max(100_000),
        bibPrefix: z.string().trim().max(5).nullable().optional(),
        bibStart: z.number().int().min(1).max(1_000_000).optional(),
        bibDigits: z.number().int().min(3).max(6).optional(),
      }),
    )
    .max(20),
});

export const addonsSchema = z.object({
  addons: z.array(z.object({ name: z.string().trim().min(1).max(80), price: z.number().int().min(0).max(100_000) })).max(20),
});

export const listEventsQuerySchema = z.object({
  type: z.enum(["race", "meetup", "virtual"]).optional(),
  province: z.string().trim().min(1).optional(),
  from: z.coerce.date().optional(),
  to: z.coerce.date().optional(),
});
