import { handler, ok } from "@/lib/api";
import { loadTeamEvent, teamStations } from "@/services/ops-teams";
import { listApplications, openPositions } from "@/services/ops-volunteer";
import { requireRunner } from "@/services/sessions";

export const dynamic = "force-dynamic";

// GET — ใบสมัครที่ทีมดูแลในงานนี้ + ตำแหน่งที่เปิดรับ
export const GET = handler(async (req, ctx: { params: Promise<{ teamId: string; eventId: string }> }) => {
  const { teamId, eventId } = await ctx.params;
  const { team, event } = await loadTeamEvent(Number(teamId), Number(eventId), await requireRunner(req));
  const [positions, applications, stations] = await Promise.all([openPositions(event.id), listApplications(event, { teamId: team.id }), teamStations(event.id)]);
  return ok({ event: { id: event.id, title: event.title, startsAt: event.startsAt }, positions, applications, stations });
});
