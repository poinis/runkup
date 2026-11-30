import { z } from "zod";
import { handler, ok } from "@/lib/api";
import { LIMITS, rateLimit } from "@/lib/rate-limit";
import { parseBody } from "@/lib/validation";
import { loginByCode } from "@/services/ops-checkin";

export const dynamic = "force-dynamic";

// POST { eventId, code } — Crew ใส่รหัสจุด → token ของจุด + รายชื่อที่จุด (ไม่ต้องมีบัญชี)
export const POST = handler(async (req) => {
  rateLimit(req, "opsCode", LIMITS.opsCode.limit, LIMITS.opsCode.windowMs);
  const { eventId, code } = await parseBody(req, z.object({ eventId: z.number().int(), code: z.string().trim().min(1).max(10) }));
  return ok(await loginByCode(eventId, code));
});
