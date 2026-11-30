import { cookies } from "next/headers";
import { z } from "zod";
import { ApiError, handler, ok } from "@/lib/api";
import { LIMITS, rateLimit } from "@/lib/rate-limit";

import type { GoogleProfile } from "@/lib/google";
import type { LineProfile } from "@/lib/line";
import { readSigned } from "@/lib/signed-cookie";
import { emailSchema, genderSchema, handleSchema, isoDateSchema, parseBody, passwordSchema, phoneSchema } from "@/lib/validation";
import { GOOGLE_PENDING_COOKIE } from "@/services/google-auth";
import { LINE_PENDING_COOKIE, saveLineProfile } from "@/services/line-auth";
import { registerRunner, toRunnerDto } from "@/services/runners";
import { createSession, sessionCookieOptions } from "@/services/sessions";

// สมัครด้วยอีเมล+รหัสผ่าน หรือ (เมื่อมี cookie LINE ที่รอสมัคร) ด้วย LINE โดยอีเมล/รหัสผ่านเป็นตัวเลือก
const bodySchema = z.object({
  email: emailSchema.optional(),
  password: passwordSchema.optional(),
  handle: handleSchema,
  fullName: z.string().trim().min(2).max(100),
  nickname: z.string().trim().min(1).max(50),
  birthDate: isoDateSchema,
  gender: genderSchema,
  phone: phoneSchema,
  province: z.string().trim().min(2).max(60),
  consent: z.boolean(),
});

export const POST = handler(async (req) => {
  rateLimit(req, "register", LIMITS.register.limit, LIMITS.register.windowMs);
  const body = await parseBody(req, bodySchema);
  if (!body.consent) throw new ApiError(400, "consent_required", "ต้องยอมรับนโยบายความเป็นส่วนตัวก่อนสมัคร");

  const store = await cookies();
  const line = readSigned<LineProfile>(store.get(LINE_PENDING_COOKIE)?.value);
  const google = readSigned<GoogleProfile>(store.get(GOOGLE_PENDING_COOKIE)?.value);
  if (!line && !google && (!body.email || !body.password)) throw new ApiError(400, "bad_request", "ต้องระบุอีเมลและรหัสผ่าน");
  if ((body.email && !body.password) || (!body.email && body.password)) {
    throw new ApiError(400, "bad_request", "อีเมลและรหัสผ่านต้องระบุคู่กัน");
  }

  const runner = await registerRunner({ ...body, line, google });
  if (line) await saveLineProfile(line).catch(() => {});
  const { token, expiresAt } = await createSession(runner.id);
  const res = ok({ runner: toRunnerDto(runner), token }, { status: 201 });
  res.cookies.set({ ...sessionCookieOptions(expiresAt), value: token });
  if (line) res.cookies.set({ name: LINE_PENDING_COOKIE, value: "", path: "/", maxAge: 0 });
  if (google) res.cookies.set({ name: GOOGLE_PENDING_COOKIE, value: "", path: "/", maxAge: 0 });
  return res;
});
