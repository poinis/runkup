import { z } from "zod";
import { ApiError, handler, ok } from "@/lib/api";
import { parseBody } from "@/lib/validation";
import { canView, getEventByIdOrSlug, roleOf } from "@/services/events";
import { selfCheckin, toRecordDto } from "@/services/records";
import { activeRegistration } from "@/services/registrations";
import { requireRunner } from "@/services/sessions";

export const dynamic = "force-dynamic";

const bodySchema = z.object({ lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180) });

// POST /api/v1/events/:id/meetup-checkin — Runner เช็กอินเองด้วย GPS ที่จุดนัด
export const POST = handler(async (req, ctx: { params: Promise<{ id: string }> }) => {
  const { id } = await ctx.params;
  const runner = await requireRunner(req);
  const event = await getEventByIdOrSlug(id);
  const role = event ? await roleOf(event.id, runner.id) : null;
  if (!event || !canView(event, role)) throw new ApiError(404, "not_found", "ไม่พบงาน");
  const { lat, lng } = await parseBody(req, bodySchema);
  const reg = await activeRegistration(event.id, runner.id);
  const record = await selfCheckin(event, reg, lat, lng);
  return ok({ record: toRecordDto(record) }, { status: 201 });
});
