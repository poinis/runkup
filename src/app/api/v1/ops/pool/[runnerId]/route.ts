import { z } from "zod";
import { ApiError, handler, ok } from "@/lib/api";
import { parseBody } from "@/lib/validation";
import { updatePool } from "@/services/ops-pool";
import { requireRunner } from "@/services/sessions";

export const dynamic = "force-dynamic";

// PATCH { status?, tags?, note? } — รับเข้าคลัง / ไม่รับ / แท็ก / หมายเหตุ (อาสาไม่เห็น)
export const PATCH = handler(async (req, ctx: { params: Promise<{ runnerId: string }> }) => {
  const owner = await requireRunner(req);
  const rid = Number((await ctx.params).runnerId);
  if (!Number.isInteger(rid) || rid <= 0) throw new ApiError(404, "not_found", "ไม่พบอาสา");
  const body = await parseBody(req, z.object({ status: z.enum(["pending", "approved", "rejected"]).optional(), tags: z.array(z.string().max(30)).max(12).optional(), note: z.string().max(500).nullable().optional() }));
  await updatePool({ ownerId: owner.id }, rid, body);
  return ok({ done: true });
});
