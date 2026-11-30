import { handler, ok } from "@/lib/api";
import { loadOps } from "@/lib/ops-api";
import { enableOps, opsOverview } from "@/services/ops";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

// POST /api/v1/ops/events/:id/enable — ผู้จัดเปิด Ops Room ของงาน (ทำซ้ำได้)
export const POST = handler(async (req, ctx: Ctx) => {
  const { id } = await ctx.params;
  const { event, access } = await loadOps(req, id, "plan");
  return ok(await opsOverview(await enableOps(event), access));
});
