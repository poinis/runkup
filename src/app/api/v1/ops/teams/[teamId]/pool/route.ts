import { handler, ok } from "@/lib/api";
import { listPool } from "@/services/ops-pool";
import { requireTeam } from "@/services/ops-teams";
import { requireRunner } from "@/services/sessions";

export const dynamic = "force-dynamic";

// GET — คลังอาสาของทีม
export const GET = handler(async (req, ctx: { params: Promise<{ teamId: string }> }) => {
  const { team } = await requireTeam(Number((await ctx.params).teamId), await requireRunner(req));
  return ok({ pool: await listPool({ teamId: team.id }) });
});
