import { z } from "zod";
import { handler, ok } from "@/lib/api";
import { parseBody } from "@/lib/validation";
import { checkOut } from "@/services/ops-checkin";

export const dynamic = "force-dynamic";

// POST { token, crewId, lat?, lng?, note? } — เลิกงาน (ออกก่อนเวลาเกิน 10 นาทีต้องมีเหตุผล)
export const POST = handler(async (req) => {
  const b = await parseBody(req, z.object({ token: z.string(), crewId: z.number().int(), lat: z.number().nullable().optional(), lng: z.number().nullable().optional(), note: z.string().max(300).nullable().optional() }));
  return ok(await checkOut(b));
});
