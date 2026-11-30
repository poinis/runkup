import { z } from "zod";
import { handler, ok } from "@/lib/api";
import { parseBody } from "@/lib/validation";
import { updatePool } from "@/services/ops-pool";
import { requireTeam } from "@/services/ops-teams";
import { requireRunner } from "@/services/sessions";

export const dynamic = "force-dynamic";

export const PATCH = handler(async (req, ctx: { params: Promise<{ teamId: string; runnerId: string }> }) => {
  const { teamId, runnerId } = await ctx.params;
  const { team } = await requireTeam(Number(teamId), await requireRunner(req));
  const body = await parseBody(req, z.object({ status: z.enum(["pending", "approved", "rejected"]).optional(), tags: z.array(z.string().max(30)).max(12).optional(), note: z.string().max(500).nullable().optional() }));
  await updatePool({ teamId: team.id }, Number(runnerId), body);
  return ok({ done: true });
});
