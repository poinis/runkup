import { z } from "zod";
import { handler, ok } from "@/lib/api";
import { parseBody } from "@/lib/validation";
import { poolCandidates } from "@/services/ops-pool";
import { loadTeamEvent } from "@/services/ops-teams";
import { addFromPool } from "@/services/ops-volunteer";
import { requireRunner } from "@/services/sessions";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ teamId: string; eventId: string }> };

// อาสาในคลังของทีมที่ยังไม่อยู่ในงานนี้ · เพิ่มลงจุดเลย
export const GET = handler(async (req, ctx: Ctx) => {
  const { teamId, eventId } = await ctx.params;
  const { team, event } = await loadTeamEvent(Number(teamId), Number(eventId), await requireRunner(req));
  return ok({ candidates: await poolCandidates(event, team.id) });
});

export const POST = handler(async (req, ctx: Ctx) => {
  const { teamId, eventId } = await ctx.params;
  const runner = await requireRunner(req);
  const { team, event } = await loadTeamEvent(Number(teamId), Number(eventId), runner);
  const body = await parseBody(req, z.object({ runnerId: z.number().int(), stationId: z.number().int() }));
  await addFromPool(event, body.runnerId, body.stationId, runner, team.id);
  return ok({ done: true }, { status: 201 });
});
