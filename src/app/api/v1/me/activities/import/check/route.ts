import { z } from "zod";
import { handler, ok } from "@/lib/api";
import { parseBody } from "@/lib/validation";
import { externalIdsStatus } from "@/services/activities";
import { requireRunner } from "@/services/sessions";

export const dynamic = "force-dynamic";

// POST /api/v1/me/activities/import/check { ids: string[] } — ก่อนนำเข้า: id ไหนมีแล้ว (ข้าม) / อยู่บัญชีอื่น
export const POST = handler(async (req) => {
  const runner = await requireRunner(req);
  const { ids } = await parseBody(req, z.object({ ids: z.array(z.string().regex(/^\d{1,20}$/)).max(10_000) }));
  const s = await externalIdsStatus(runner.id, "strava", ids);
  return ok({ existing: s.mine, taken: s.others });
});
