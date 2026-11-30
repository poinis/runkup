import { ApiError, handler, ok } from "@/lib/api";
import { getEventByIdOrSlug, roleOf } from "@/services/events";
import { eventSummary } from "@/services/summary";
import { requireRunner } from "@/services/sessions";

export const dynamic = "force-dynamic";

// GET /api/v1/events/:id/summary — แดชบอร์ดผู้จัด: ยอดต่อระยะ/สถานะ/เสื้อ
export const GET = handler(async (req, ctx: { params: Promise<{ id: string }> }) => {
  const { id } = await ctx.params;
  const runner = await requireRunner(req);
  const event = await getEventByIdOrSlug(id);
  if (!event) throw new ApiError(404, "not_found", "ไม่พบงาน");
  const role = await roleOf(event.id, runner.id);
  if (!role && !runner.isAdmin) throw new ApiError(403, "forbidden", "เฉพาะทีมงานของงานนี้");
  return ok(await eventSummary(event));
});
