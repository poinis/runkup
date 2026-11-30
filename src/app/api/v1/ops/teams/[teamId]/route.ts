import { z } from "zod";
import { handler, ok } from "@/lib/api";
import { parseBody } from "@/lib/validation";
import { requireTeam, teamDetail, updateTeam } from "@/services/ops-teams";
import { requireRunner } from "@/services/sessions";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ teamId: string }> };

export const GET = handler(async (req, ctx: Ctx) => {
  const { team, role } = await requireTeam(Number((await ctx.params).teamId), await requireRunner(req));
  return ok({ ...(await teamDetail(team.id)), role });
});

export const PATCH = handler(async (req, ctx: Ctx) => {
  const { team } = await requireTeam(Number((await ctx.params).teamId), await requireRunner(req), "leader");
  const body = await parseBody(req, z.object({ name: z.string().trim().min(2).max(80).optional(), about: z.string().max(500).nullable().optional() }));
  return ok({ team: await updateTeam(team.id, body) });
});
