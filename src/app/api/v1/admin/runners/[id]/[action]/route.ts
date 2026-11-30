import { z } from "zod";
import { ApiError, handler, ok } from "@/lib/api";
import { parseBody } from "@/lib/validation";
import { requireAdmin, setRunnerSuspended } from "@/services/admin";
import { getRunnerByRunnerId, toRunnerDto } from "@/services/runners";
import { requireRunner } from "@/services/sessions";
import { refreshLineProfile } from "@/services/line-auth";

export const dynamic = "force-dynamic";

// POST /api/v1/admin/runners/:runnerId/suspend | unsuspend | line-refresh
export const POST = handler(async (req, ctx: { params: Promise<{ id: string; action: string }> }) => {
  const { id, action } = await ctx.params;
  const admin = await requireRunner(req);
  requireAdmin(admin);
  const target = await getRunnerByRunnerId(id);
  if (!target) throw new ApiError(404, "not_found", "ไม่พบนักวิ่ง");
  if (action === "line-refresh") {
    if (!(await refreshLineProfile(target.id))) throw new ApiError(404, "no_line", "นักวิ่งคนนี้ไม่ได้ผูก LINE");
    return ok({ refreshed: true });
  }
  if (target.id === admin.id) throw new ApiError(400, "bad_request", "ระงับตัวเองไม่ได้");
  const { note } = await parseBody(req, z.object({ note: z.string().trim().max(500).optional() })).catch(() => ({ note: undefined }));
  if (action !== "suspend" && action !== "unsuspend") throw new ApiError(404, "not_found", "ไม่พบคำสั่ง");
  const updated = await setRunnerSuspended(admin, target, action === "suspend", note);
  return ok({ runner: toRunnerDto(updated) });
});
