import { ApiError, handler, ok } from "@/lib/api";
import { loadOps } from "@/lib/ops-api";
import { revokeShareLink } from "@/services/ops-share";

export const dynamic = "force-dynamic";

// DELETE — ยกเลิกลิงก์ (คนที่เปิดอยู่ใช้ต่อไม่ได้ทันที)
export const DELETE = handler(async (req, ctx: { params: Promise<{ id: string; lid: string }> }) => {
  const { id, lid } = await ctx.params;
  const { event } = await loadOps(req, id, "plan");
  const n = Number(lid);
  if (!Number.isInteger(n) || n <= 0) throw new ApiError(404, "not_found", "ไม่พบลิงก์");
  await revokeShareLink(event.id, n);
  return ok({ revoked: true });
});
