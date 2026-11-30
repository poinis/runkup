import { z } from "zod";
import { handler, ok } from "@/lib/api";
import { loadOps, loadOpsView } from "@/lib/ops-api";
import { parseBody } from "@/lib/validation";
import { addDelivery, listDeliveries } from "@/services/ops-plan";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

export const GET = handler(async (req, ctx: Ctx) => {
  const { id } = await ctx.params;
  const { event, teams } = await loadOpsView(req, id, "supply");
  return ok(await listDeliveries(event.id, teams));
});

// POST { stationId, item, qty } — เพิ่มรายการเอง (ผู้จัด)
export const POST = handler(async (req, ctx: Ctx) => {
  const { id } = await ctx.params;
  const { event } = await loadOps(req, id, "plan");
  const body = await parseBody(req, z.object({ stationId: z.number().int(), item: z.string().trim().min(1).max(50), qty: z.number().positive().max(1_000_000) }));
  return ok({ delivery: await addDelivery(event, body) }, { status: 201 });
});
