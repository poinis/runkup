import { handler, ok } from "@/lib/api";
import { loadOpsView } from "@/lib/ops-api";
import { listIncidents, scopeIncidents } from "@/services/ops-control";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

export const GET = handler(async (req, ctx: Ctx) => {
  const { id } = await ctx.params;
  const { event, access, teams } = await loadOpsView(req, id, "control");
  const list = await listIncidents(event.id);
  return ok({ incidents: access === "viewer" ? scopeIncidents(list, teams) : list });
});
