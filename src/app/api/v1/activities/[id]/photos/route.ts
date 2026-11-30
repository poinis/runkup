import { z } from "zod";
import { ApiError, handler, ok } from "@/lib/api";
import { LIMITS, rateLimit } from "@/lib/rate-limit";
import { parseBody } from "@/lib/validation";
import { addActivityPhoto, ownActivity, removeActivityPhoto, toActivityDto } from "@/services/activities";
import { requireRunner } from "@/services/sessions";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

// POST multipart "photo" — เพิ่มรูปให้การซ้อม
export const POST = handler(async (req, ctx: Ctx) => {
  rateLimit(req, "upload", LIMITS.upload.limit, LIMITS.upload.windowMs);
  const { id } = await ctx.params;
  const runner = await requireRunner(req);
  const a = await ownActivity(runner.id, Number(id));
  const form = await req.formData().catch(() => null);
  const file = form?.get("photo");
  if (!(file instanceof File)) throw new ApiError(400, "bad_request", "ต้องแนบไฟล์รูปในฟิลด์ photo");
  return ok({ activity: toActivityDto(await addActivityPhoto(a, file)) }, { status: 201 });
});

// DELETE { url } — ลบรูป
export const DELETE = handler(async (req, ctx: Ctx) => {
  const { id } = await ctx.params;
  const runner = await requireRunner(req);
  const a = await ownActivity(runner.id, Number(id));
  const { url } = await parseBody(req, z.object({ url: z.string().min(1) }));
  return ok({ activity: toActivityDto(await removeActivityPhoto(a, url)) });
});
