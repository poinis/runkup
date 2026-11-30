import { ApiError, handler, ok } from "@/lib/api";
import { getEventByIdOrSlug, getOrganizer, publishEvent, requireOrganizer, setStatus, toEventDto } from "@/services/events";
import { requireRunner } from "@/services/sessions";

export const dynamic = "force-dynamic";

// POST /api/v1/events/:id/publish | close | cancel
export const POST = handler(async (req, ctx: { params: Promise<{ id: string; action: string }> }) => {
  const { id, action } = await ctx.params;
  const runner = await requireRunner(req);
  const event = await getEventByIdOrSlug(id);
  if (!event) throw new ApiError(404, "not_found", "ไม่พบงาน");
  await requireOrganizer(event, runner);

  let updated;
  if (action === "publish") updated = await publishEvent(event);
  else if (action === "close") updated = await setStatus(event, "closed");
  else if (action === "cancel") updated = await setStatus(event, "cancelled");
  else throw new ApiError(404, "not_found", "ไม่พบคำสั่ง");

  return ok({ event: toEventDto(updated, await getOrganizer(event.id)) });
});
