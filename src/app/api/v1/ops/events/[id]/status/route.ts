import { handler, ok } from "@/lib/api";
import { loadOpsView } from "@/lib/ops-api";
import { controlStatus, scopeStatus } from "@/services/ops-control";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

// GET — สถานะห้องควบคุม: ทุกจุด ทุกคน ตัวเลขรวม (ผู้จัด/ผู้ควบคุม)
export const GET = handler(async (req, ctx: Ctx) => {
  const { id } = await ctx.params;
  const { event, access, teams } = await loadOpsView(req, id, "control");
  const st = await controlStatus(event);
  return ok(access === "viewer" ? scopeStatus(st, teams) : st);
});
