import { handler, ok } from "@/lib/api";
import { loadOps } from "@/lib/ops-api";
import { unlinkTeam } from "@/services/ops-teams";

export const dynamic = "force-dynamic";

// DELETE — ผู้จัดยกเลิกการผูกทีมอาสากับงาน
export const DELETE = handler(async (req, ctx: { params: Promise<{ id: string; teamId: string }> }) => {
  const { id, teamId } = await ctx.params;
  const { event } = await loadOps(req, id, "plan");
  await unlinkTeam(event.id, Number(teamId));
  return ok({ unlinked: true });
});
