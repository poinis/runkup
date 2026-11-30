import { handler, ok } from "@/lib/api";
import { loadOps } from "@/lib/ops-api";
import { applyNeed } from "@/services/ops-plan";

export const dynamic = "force-dynamic";

// POST — ตั้งจำนวนคนที่ต้องการของจุดน้ำ/แพทย์ตามสูตร
export const POST = handler(async (req, ctx: { params: Promise<{ id: string }> }) => {
  const { id } = await ctx.params;
  const { event } = await loadOps(req, id, "plan");
  return ok({ updated: await applyNeed(event) });
});
