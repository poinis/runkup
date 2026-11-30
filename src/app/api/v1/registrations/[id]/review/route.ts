import { z } from "zod";
import { ApiError, handler, ok } from "@/lib/api";
import { parseBody } from "@/lib/validation";
import { roleOf } from "@/services/events";
import { distanceOf, eventOf } from "@/services/race-registration";
import { getRegistration, toRegistrationDto } from "@/services/registrations";
import { toDistanceDto } from "@/services/race";
import { listSlips, reviewSlip, toSlipDto } from "@/services/slips";
import { requireRunner } from "@/services/sessions";
import { notifyReviewed } from "@/services/notifications";

export const dynamic = "force-dynamic";

const bodySchema = z.object({ outcome: z.enum(["confirm", "reject"]), note: z.string().trim().max(500).optional() });

// POST /api/v1/registrations/:id/review — organizer/staff ตรวจสลิป
export const POST = handler(async (req, ctx: { params: Promise<{ id: string }> }) => {
  const { id } = await ctx.params;
  const reviewer = await requireRunner(req);
  const reg = await getRegistration(Number(id));
  if (!reg) throw new ApiError(404, "not_found", "ไม่พบการสมัคร");
  const event = await eventOf(reg);
  const role = await roleOf(event.id, reviewer.id);
  if (!role && !reviewer.isAdmin) throw new ApiError(403, "forbidden", "เฉพาะทีมงานของงานนี้");
  const { outcome, note } = await parseBody(req, bodySchema);
  const updated = await reviewSlip(reg, reviewer, outcome, note);
  await notifyReviewed(updated, event, outcome, note);
  const [d, slips] = await Promise.all([distanceOf(updated), listSlips(updated.id)]);
  return ok({ registration: { ...toRegistrationDto(updated, event, undefined, d ? toDistanceDto(d) : null), slips: slips.map(toSlipDto) } });
});
