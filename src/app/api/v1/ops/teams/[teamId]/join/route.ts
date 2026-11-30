import { z } from "zod";
import { handler, ok } from "@/lib/api";
import { rateLimit } from "@/lib/rate-limit";
import { parseBody } from "@/lib/validation";
import { linkByCode, requireTeam } from "@/services/ops-teams";
import { requireRunner } from "@/services/sessions";

export const dynamic = "force-dynamic";

// POST { code } — ผูกทีมเข้างานด้วยรหัสเชิญจากผู้จัด (หัวหน้าทีม)
export const POST = handler(async (req, ctx: { params: Promise<{ teamId: string }> }) => {
  rateLimit(req, "team-join", 10, 10 * 60_000);
  const runner = await requireRunner(req);
  const { team } = await requireTeam(Number((await ctx.params).teamId), runner, "leader");
  const { code } = await parseBody(req, z.object({ code: z.string().trim().min(4).max(12) }));
  return ok({ event: await linkByCode(team.id, code, runner) });
});
