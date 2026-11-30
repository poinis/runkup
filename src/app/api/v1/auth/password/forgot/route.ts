import { z } from "zod";
import { handler, ok } from "@/lib/api";
import { LIMITS, rateLimit } from "@/lib/rate-limit";
import { emailSchema, parseBody } from "@/lib/validation";
import { requestPasswordReset } from "@/services/password-reset";

export const dynamic = "force-dynamic";

// POST /api/v1/auth/password/forgot { email } — ตอบ ok เสมอ (ไม่เปิดเผยว่ามีบัญชีไหม)
export const POST = handler(async (req) => {
  rateLimit(req, "register", LIMITS.register.limit, LIMITS.register.windowMs);
  const { email } = await parseBody(req, z.object({ email: emailSchema }));
  const r = await requestPasswordReset(email);
  return ok({ sent: true, channels: r.channels, ...(r.debugToken ? { debugToken: r.debugToken } : {}) });
});
