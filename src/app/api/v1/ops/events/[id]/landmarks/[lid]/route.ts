import { ApiError, handler, ok } from "@/lib/api";
import { loadOps } from "@/lib/ops-api";
import { parseBody } from "@/lib/validation";
import { deleteLandmark, landmarkPatchSchema, updateLandmark } from "@/services/ops-landmarks";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string; lid: string }> };
const lidOf = (s: string) => {
  const n = Number(s);
  if (!Number.isInteger(n) || n <= 0) throw new ApiError(404, "not_found", "ไม่พบแลนด์มาร์ก");
  return n;
};

// PATCH — แก้/ย้าย (ผู้จัด)
export const PATCH = handler(async (req, ctx: Ctx) => {
  const { id, lid } = await ctx.params;
  const { event } = await loadOps(req, id, "plan");
  return ok({ landmark: await updateLandmark(event.id, lidOf(lid), await parseBody(req, landmarkPatchSchema)) });
});

export const DELETE = handler(async (req, ctx: Ctx) => {
  const { id, lid } = await ctx.params;
  const { event } = await loadOps(req, id, "plan");
  await deleteLandmark(event.id, lidOf(lid));
  return ok({ deleted: true });
});
