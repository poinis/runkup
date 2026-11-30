import { handler, ok } from "@/lib/api";
import { loadOps } from "@/lib/ops-api";
import { parseBody } from "@/lib/validation";
import { deleteCrew, toCrewDto, updateCrew } from "@/services/ops-crew";
import { crewSchema } from "@/lib/ops-schemas";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string; cid: string }> };

export const PATCH = handler(async (req, ctx: Ctx) => {
  const { id, cid } = await ctx.params;
  const { event } = await loadOps(req, id, "plan");
  const b = await parseBody(req, crewSchema.partial());
  return ok({ crew: toCrewDto(await updateCrew(event.id, Number(cid), b)) });
});

export const DELETE = handler(async (req, ctx: Ctx) => {
  const { id, cid } = await ctx.params;
  const { event } = await loadOps(req, id, "plan");
  await deleteCrew(event.id, Number(cid));
  return ok({ deleted: true });
});
