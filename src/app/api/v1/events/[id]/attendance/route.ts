import { z } from "zod";
import { ApiError, handler, ok } from "@/lib/api";
import { parseBody } from "@/lib/validation";
import { getEventByIdOrSlug, roleOf } from "@/services/events";
import { markAttendance } from "@/services/records";
import { requireRunner } from "@/services/sessions";

export const dynamic = "force-dynamic";

const bodySchema = z.object({ registrationIds: z.array(z.number().int().positive()).max(500) });

// POST /api/v1/events/:id/attendance — organizer/staff ติ๊กชื่อผู้มาจริง
export const POST = handler(async (req, ctx: { params: Promise<{ id: string }> }) => {
  const { id } = await ctx.params;
  const runner = await requireRunner(req);
  const event = await getEventByIdOrSlug(id);
  if (!event) throw new ApiError(404, "not_found", "ไม่พบงาน");
  const role = await roleOf(event.id, runner.id);
  if (!role && !runner.isAdmin) throw new ApiError(403, "forbidden", "เฉพาะทีมงานของงานนี้");
  const { registrationIds } = await parseBody(req, bodySchema);
  return ok(await markAttendance(event, registrationIds));
});
