import { z } from "zod";
import { handler, ok } from "@/lib/api";
import { LIMITS, rateLimit } from "@/lib/rate-limit";
import { parseBody, passwordSchema } from "@/lib/validation";
import { resetPassword } from "@/services/password-reset";

export const dynamic = "force-dynamic";

// POST /api/v1/auth/password/reset { token, password }
export const POST = handler(async (req) => {
  rateLimit(req, "login", LIMITS.login.limit, LIMITS.login.windowMs);
  const { token, password } = await parseBody(req, z.object({ token: z.string().min(10).max(200), password: passwordSchema }));
  await resetPassword(token, password);
  return ok({ reset: true });
});
