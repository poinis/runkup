import { handler, ok } from "@/lib/api";
import { loadOps } from "@/lib/ops-api";
import { crewSchema } from "@/lib/ops-schemas";
import { parseBody } from "@/lib/validation";
import { addCrew, listCrew, listTeams, toCrewDto } from "@/services/ops-crew";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };



export const GET = handler(async (req, ctx: Ctx) => {
  const { id } = await ctx.params;
  const { event } = await loadOps(req, id, "view");
  const [crew, teams] = await Promise.all([listCrew(event.id), listTeams(event.id)]);
  return ok({ crew: crew.map(toCrewDto), teams });
});

export const POST = handler(async (req, ctx: Ctx) => {
  const { id } = await ctx.params;
  const { event } = await loadOps(req, id, "plan");
  const b = await parseBody(req, crewSchema);
  return ok({ crew: toCrewDto(await addCrew(event.id, b)) }, { status: 201 });
});
