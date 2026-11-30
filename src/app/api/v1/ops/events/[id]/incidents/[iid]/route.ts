import { z } from "zod";
import { handler, ok } from "@/lib/api";
import { loadOps } from "@/lib/ops-api";
import { parseBody } from "@/lib/validation";
import { setIncidentStatus } from "@/services/ops-control";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string; iid: string }> };

// POST { action: accept | close | reopen }
export const POST = handler(async (req, ctx: Ctx) => {
  const { id, iid } = await ctx.params;
  const { event, runner } = await loadOps(req, id, "view");
  const { action } = await parseBody(req, z.object({ action: z.enum(["accept", "close", "reopen"]) }));
  await setIncidentStatus(event.id, Number(iid), action, runner.id);
  return ok({ done: true });
});
