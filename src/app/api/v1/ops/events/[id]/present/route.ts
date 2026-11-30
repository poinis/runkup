import { handler, ok } from "@/lib/api";
import { loadOpsView } from "@/lib/ops-api";
import { presentPayload } from "@/services/ops-present";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

export const GET = handler(async (req, ctx: Ctx) => {
  const { id } = await ctx.params;
  const { event, teams } = await loadOpsView(req, id, "present");
  return ok(await presentPayload(event, false, teams));
});
