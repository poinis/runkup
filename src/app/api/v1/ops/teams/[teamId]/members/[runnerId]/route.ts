import { handler, ok } from "@/lib/api";
import { removeMember, requireTeam } from "@/services/ops-teams";
import { requireRunner } from "@/services/sessions";

export const dynamic = "force-dynamic";

export const DELETE = handler(async (req, ctx: { params: Promise<{ teamId: string; runnerId: string }> }) => {
  const { teamId, runnerId } = await ctx.params;
  const { team } = await requireTeam(Number(teamId), await requireRunner(req), "leader");
  await removeMember(team.id, Number(runnerId));
  return ok({ removed: true });
});
