import { ApiError, handler, ok } from "@/lib/api";
import { getEventByIdOrSlug } from "@/services/events";
import { cancelRegistration, getRegistration, toRegistrationDto } from "@/services/registrations";
import { requireRunner } from "@/services/sessions";

export const dynamic = "force-dynamic";

// POST /api/v1/registrations/:id/cancel — Runner ยกเลิกการสมัครของตัวเอง
export const POST = handler(async (req, ctx: { params: Promise<{ id: string }> }) => {
  const { id } = await ctx.params;
  const runner = await requireRunner(req);
  const reg = await getRegistration(Number(id));
  if (!reg) throw new ApiError(404, "not_found", "ไม่พบการสมัคร");
  if (reg.runnerId !== runner.id) throw new ApiError(403, "forbidden", "ยกเลิกได้เฉพาะของตัวเอง");
  const event = (await getEventByIdOrSlug(String(reg.eventId)))!;
  const updated = await cancelRegistration(reg, event);
  return ok({ registration: toRegistrationDto(updated, event) });
});
