import { ApiError, handler, ok } from "@/lib/api";
import { getEventByIdOrSlug, roleOf } from "@/services/events";
import { requireRunner } from "@/services/sessions";
import { listEventSubmissions } from "@/services/virtual";

export const dynamic = "force-dynamic";

// GET /api/v1/events/:id/submissions?status= — organizer/staff
export const GET = handler(async (req, ctx: { params: Promise<{ id: string }> }) => {
  const { id } = await ctx.params;
  const runner = await requireRunner(req);
  const event = await getEventByIdOrSlug(id);
  if (!event) throw new ApiError(404, "not_found", "ไม่พบงาน");
  const role = await roleOf(event.id, runner.id);
  if (!role && !runner.isAdmin) throw new ApiError(403, "forbidden", "เฉพาะทีมงานของงานนี้");
  const status = new URL(req.url).searchParams.get("status") ?? undefined;
  return ok({ submissions: await listEventSubmissions(event.id, status) });
});
