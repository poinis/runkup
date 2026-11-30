import { z } from "zod";
import { handler, ok } from "@/lib/api";
import { loadOps } from "@/lib/ops-api";
import { parseBody } from "@/lib/validation";
import { listTeams, saveTeams } from "@/services/ops-crew";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

export const GET = handler(async (req, ctx: Ctx) => {
  const { id } = await ctx.params;
  const { event } = await loadOps(req, id, "view");
  return ok({ teams: await listTeams(event.id) });
});

// PUT { teams: [{ key, name, color }] } — แทนที่ทั้งชุด (ลำดับ = ลำดับที่แสดง)
export const PUT = handler(async (req, ctx: Ctx) => {
  const { id } = await ctx.params;
  const { event } = await loadOps(req, id, "plan");
  const { teams } = await parseBody(
    req,
    z.object({
      teams: z
        .array(z.object({ key: z.string().regex(/^[a-z0-9_-]{1,30}$/), name: z.string().trim().min(1).max(40), color: z.string().regex(/^#[0-9a-fA-F]{6}$/) }))
        .min(1)
        .max(20),
    }),
  );
  return ok({ teams: await saveTeams(event.id, teams) });
});
