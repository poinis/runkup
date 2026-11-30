import { z } from "zod";
import { ApiError, handler, ok } from "@/lib/api";
import { parseBody } from "@/lib/validation";
import { roleOf } from "@/services/events";
import { requireRunner } from "@/services/sessions";
import { getSubmission, reviewSubmission, toSubmissionDto } from "@/services/virtual";

export const dynamic = "force-dynamic";

const bodySchema = z.object({ outcome: z.enum(["approve", "reject"]), note: z.string().trim().max(500).optional() });

// POST /api/v1/submissions/:id/review — organizer/staff อนุมัติ/ปฏิเสธหลักฐาน
export const POST = handler(async (req, ctx: { params: Promise<{ id: string }> }) => {
  const { id } = await ctx.params;
  const reviewer = await requireRunner(req);
  const found = await getSubmission(Number(id));
  if (!found) throw new ApiError(404, "not_found", "ไม่พบหลักฐาน");
  const role = await roleOf(found.reg.eventId, reviewer.id);
  if (!role && !reviewer.isAdmin) throw new ApiError(403, "forbidden", "เฉพาะทีมงานของงานนี้");
  const { outcome, note } = await parseBody(req, bodySchema);
  const result = await reviewSubmission(found.sub, reviewer, outcome, note);
  return ok({ submission: toSubmissionDto(result.submission), recordCreated: result.recordCreated });
});
