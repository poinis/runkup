import { z } from "zod";
import { handler, ok } from "@/lib/api";
import { loadOps } from "@/lib/ops-api";
import { parseBody } from "@/lib/validation";
import { poolCandidates } from "@/services/ops-pool";
import { addFromPool } from "@/services/ops-volunteer";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

// GET — อาสาในคลังที่ยังไม่อยู่ในงานนี้ · POST { runnerId, stationId } — เพิ่มลงจุดเลย (ผู้จัด)
export const GET = handler(async (req, ctx: Ctx) => {
  const { event } = await loadOps(req, (await ctx.params).id, "plan");
  return ok({ candidates: await poolCandidates(event) });
});

export const POST = handler(async (req, ctx: Ctx) => {
  const { event, runner } = await loadOps(req, (await ctx.params).id, "plan");
  const body = await parseBody(req, z.object({ runnerId: z.number().int(), stationId: z.number().int() }));
  await addFromPool(event, body.runnerId, body.stationId, runner);
  return ok({ done: true }, { status: 201 });
});
