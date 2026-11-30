import { z } from "zod";
import { ApiError, handler, ok } from "@/lib/api";
import { parseBody } from "@/lib/validation";
import { cancelMine, checkinSession } from "@/services/ops-volunteer";
import { requireRunner } from "@/services/sessions";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ vid: string; action: string }> };

// POST cancel { reason? } — ยกเลิกเอง · POST checkin — ได้ token จุดของตัวเองสำหรับหน้าเช็กอิน
export const POST = handler(async (req, ctx: Ctx) => {
  const { vid, action } = await ctx.params;
  const runner = await requireRunner(req);
  const id = Number(vid);
  if (!Number.isInteger(id) || id <= 0) throw new ApiError(404, "not_found", "ไม่พบรายการ");
  if (action === "cancel") {
    const { reason } = await parseBody(req, z.object({ reason: z.string().max(200).nullable().optional() }));
    return ok(await cancelMine(runner.id, id, reason ?? null));
  }
  if (action === "checkin") return ok(await checkinSession(runner.id, id));
  throw new ApiError(404, "not_found", "ไม่พบ");
});
