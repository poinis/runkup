import { ApiError, handler, ok } from "@/lib/api";
import { loadOps } from "@/lib/ops-api";
import { LIMITS, rateLimit } from "@/lib/rate-limit";
import { setLandmarkPhoto } from "@/services/ops-landmarks";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string; lid: string }> };

// POST multipart "photo" — รูปแลนด์มาร์ก (แทนที่ของเดิม) · DELETE = ลบรูป
export const POST = handler(async (req, ctx: Ctx) => {
  rateLimit(req, "upload", LIMITS.upload.limit, LIMITS.upload.windowMs);
  const { id, lid } = await ctx.params;
  const { event } = await loadOps(req, id, "plan");
  const form = await req.formData().catch(() => null);
  const file = form?.get("photo");
  if (!(file instanceof File)) throw new ApiError(400, "bad_request", "ต้องแนบรูปในฟิลด์ photo");
  return ok({ landmark: await setLandmarkPhoto(event.id, Number(lid), file) });
});

export const DELETE = handler(async (req, ctx: Ctx) => {
  const { id, lid } = await ctx.params;
  const { event } = await loadOps(req, id, "plan");
  return ok({ landmark: await setLandmarkPhoto(event.id, Number(lid), null) });
});
