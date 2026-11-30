import { handler, ok } from "@/lib/api";
import { loadTeamEvent, requireTeam, unlinkTeam } from "@/services/ops-teams";
import { requireRunner } from "@/services/sessions";

export const dynamic = "force-dynamic";

// DELETE — ทีมออกจากงาน (หัวหน้าทีม)
export const DELETE = handler(async (req, ctx: { params: Promise<{ teamId: string; eventId: string }> }) => {
  const { teamId, eventId } = await ctx.params;
  const runner = await requireRunner(req);
  const { team, event } = await loadTeamEvent(Number(teamId), Number(eventId), runner);
  await requireTeam(team.id, runner, "leader");
  await unlinkTeam(event.id, team.id);
  return ok({ unlinked: true });
});
