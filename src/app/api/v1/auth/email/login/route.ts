import { z } from "zod";
import { handler, ok } from "@/lib/api";
import { LIMITS, rateLimit } from "@/lib/rate-limit";

import { emailSchema, parseBody } from "@/lib/validation";
import { loginWithEmail, toRunnerDto } from "@/services/runners";
import { createSession, sessionCookieOptions } from "@/services/sessions";

const bodySchema = z.object({ email: emailSchema, password: z.string().min(1) });

export const POST = handler(async (req) => {
  rateLimit(req, "login", LIMITS.login.limit, LIMITS.login.windowMs);
  const { email, password } = await parseBody(req, bodySchema);
  const runner = await loginWithEmail(email, password);
  const { token, expiresAt } = await createSession(runner.id);
  const res = ok({ runner: toRunnerDto(runner), token });
  res.cookies.set({ ...sessionCookieOptions(expiresAt), value: token });
  return res;
});
