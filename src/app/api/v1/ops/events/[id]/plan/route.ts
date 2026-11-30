import { z } from "zod";
import { handler, ok } from "@/lib/api";
import { loadOps, loadOpsView } from "@/lib/ops-api";
import { parseBody } from "@/lib/validation";
import { planFor, savePlanParams } from "@/services/ops-plan";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

// GET — ผลคำนวณของใช้/กำลังคนต่อจุด + ระดับงาน
export const GET = handler(async (req, ctx: Ctx) => {
  const { id } = await ctx.params;
  const { event, teams } = await loadOpsView(req, id, "plan");
  return ok(await planFor(event, teams));
});

// PUT { params?: {key: number|null}, reset?: true } — แก้ค่าสูตร (ผู้จัด)
export const PUT = handler(async (req, ctx: Ctx) => {
  const { id } = await ctx.params;
  const { event } = await loadOps(req, id, "plan");
  const body = await parseBody(req, z.object({ params: z.record(z.string(), z.number().min(0).max(1_000_000).nullable()).optional(), reset: z.boolean().optional() }));
  return ok(await planFor(await savePlanParams(event, body)));
});
