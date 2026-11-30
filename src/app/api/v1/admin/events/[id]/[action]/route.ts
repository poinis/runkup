import { z } from "zod";
import { ApiError, handler, ok } from "@/lib/api";
import { parseBody } from "@/lib/validation";
import { approveEvent, rejectEvent, requireAdmin, suspendEvent } from "@/services/admin";
import { getEventByIdOrSlug, getOrganizer, toEventDto } from "@/services/events";
import { requireRunner } from "@/services/sessions";

export const dynamic = "force-dynamic";

const bodySchema = z.object({ note: z.string().trim().max(500).optional() });

// POST /api/v1/admin/events/:id/approve | reject
export const POST = handler(async (req, ctx: { params: Promise<{ id: string; action: string }> }) => {
  const { id, action } = await ctx.params;
  const admin = await requireRunner(req);
  requireAdmin(admin);
  const event = await getEventByIdOrSlug(id);
  if (!event) throw new ApiError(404, "not_found", "ไม่พบงาน");
  const { note } = await parseBody(req, bodySchema).catch(() => ({ note: undefined }));

  let updated;
  if (action === "approve") updated = await approveEvent(admin, event, note);
  else if (action === "reject") {
    if (!note) throw new ApiError(400, "bad_request", "ต้องระบุเหตุผลที่ปฏิเสธ");
    updated = await rejectEvent(admin, event, note);
  } else if (action === "suspend") updated = await suspendEvent(admin, event, note);
  else throw new ApiError(404, "not_found", "ไม่พบคำสั่ง");

  return ok({ event: toEventDto(updated, await getOrganizer(event.id)) });
});
