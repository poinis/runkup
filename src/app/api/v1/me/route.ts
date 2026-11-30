import { z } from "zod";
import { handler, ok } from "@/lib/api";
import { genderSchema, handleSchema, isoDateSchema, parseBody, phoneSchema } from "@/lib/validation";
import { getPrivate, toPrivateDto, toRunnerDto, updateRunner, upsertPrivate } from "@/services/runners";
import { requireRunner } from "@/services/sessions";
import { deleteAccount } from "@/services/account";

export const dynamic = "force-dynamic";

const nullableStr = (max: number) => z.string().trim().max(max).nullable().optional();

const patchSchema = z.object({
  handle: handleSchema.optional(),
  fullName: z.string().trim().min(2).max(100).optional(),
  nickname: z.string().trim().min(1).max(50).optional(),
  birthDate: isoDateSchema.optional(),
  gender: genderSchema.optional(),
  phone: phoneSchema.optional(),
  province: z.string().trim().min(2).max(60).optional(),
  profileHidden: z.boolean().optional(),
  notifyEmail: z.boolean().optional(),
  notifySocialLine: z.boolean().optional(),
  private: z
    .object({
      nationalId: z.string().trim().regex(/^\d{13}$/, "เลขบัตรประชาชนต้องมี 13 หลัก").nullable().optional(),
      bloodType: nullableStr(5),
      emergencyName: nullableStr(100),
      emergencyPhone: nullableStr(20),
      defaultShirtSize: nullableStr(10),
    })
    .optional(),
});

export const GET = handler(async (req) => {
  const runner = await requireRunner(req);
  const priv = await getPrivate(runner.id);
  return ok({ runner: toRunnerDto(runner), private: toPrivateDto(priv) });
});

// DELETE /api/v1/me { password } หรือ { confirm: true } (บัญชี LINE อย่างเดียว) — ลบบัญชีแบบ anonymize
export const DELETE = handler(async (req) => {
  const runner = await requireRunner(req);
  const body = await parseBody(req, z.object({ password: z.string().optional(), confirm: z.boolean().optional() })).catch(() => ({ password: undefined, confirm: undefined }));
  await deleteAccount(runner, body);
  const res = ok({ deleted: true });
  res.cookies.set({ name: "rk_session", value: "", path: "/", maxAge: 0 });
  return res;
});

export const PATCH = handler(async (req) => {
  const runner = await requireRunner(req);
  const { private: priv, ...basic } = await parseBody(req, patchSchema);
  const updated = Object.keys(basic).length ? await updateRunner(runner.id, basic) : runner;
  const privRow = priv ? await upsertPrivate(runner.id, priv) : await getPrivate(runner.id);
  return ok({ runner: toRunnerDto(updated), private: toPrivateDto(privRow) });
});
