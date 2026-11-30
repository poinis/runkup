import { z } from "zod";
import { handler, ok } from "@/lib/api";
import { loadOps } from "@/lib/ops-api";
import { parseBody } from "@/lib/validation";
import { saveOpsSettings } from "@/services/ops-control";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };
const hm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "เวลาต้องเป็น HH:MM").nullable().optional();

// PUT { checkinOpen?, checkinClose?, schedule? } — ผู้จัดตั้งช่วงเช็กอินและกำหนดการวันงาน
export const PUT = handler(async (req, ctx: Ctx) => {
  const { id } = await ctx.params;
  const { event } = await loadOps(req, id, "plan");
  const b = await parseBody(req, z.object({ checkinOpen: hm, checkinClose: hm, schedule: z.string().max(2000).nullable().optional() }));
  const e = await saveOpsSettings(event, b);
  return ok({ checkinOpen: e.opsCheckinOpen, checkinClose: e.opsCheckinClose, schedule: e.opsSchedule });
});
