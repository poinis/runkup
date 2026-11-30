import { z } from "zod";
import { handler, ok } from "@/lib/api";
import { loadOps } from "@/lib/ops-api";
import { parseBody } from "@/lib/validation";
import { confirmCheckin, manualCheckin, manualCheckout, undoCheckout, unbindDevice } from "@/services/ops-control";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

// POST { action, crewId? | checkinId? } — คำสั่งของผู้ควบคุมวันงาน (ผู้จัดทำได้ด้วย)
export const POST = handler(async (req, ctx: Ctx) => {
  const { id } = await ctx.params;
  const { event, runner } = await loadOps(req, id, "view");
  const b = await parseBody(
    req,
    z.discriminatedUnion("action", [
      z.object({ action: z.literal("confirm"), checkinId: z.number().int() }),
      z.object({ action: z.enum(["checkin", "checkout", "undo-checkout", "unbind"]), crewId: z.number().int() }),
    ]),
  );
  if (b.action === "confirm") await confirmCheckin(event.id, b.checkinId, runner.id);
  else if (b.action === "checkin") await manualCheckin(event.id, b.crewId, runner.id);
  else if (b.action === "checkout") await manualCheckout(event.id, b.crewId);
  else if (b.action === "undo-checkout") await undoCheckout(event.id, b.crewId);
  else await unbindDevice(event.id, b.crewId);
  return ok({ done: true });
});
