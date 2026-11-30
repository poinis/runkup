import { z } from "zod";
import { ApiError, handler, ok } from "@/lib/api";
import { LIMITS, rateLimit } from "@/lib/rate-limit";
import { parseBody } from "@/lib/validation";
import { toRecordDto } from "@/services/records";
import { addPhoto, ownSelfRecord, removePhoto } from "@/services/self-records";
import { requireRunner } from "@/services/sessions";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

// POST multipart field "photo" — เพิ่มรูปให้ประวัติ
export const POST = handler(async (req, ctx: Ctx) => {
  rateLimit(req, "upload", LIMITS.upload.limit, LIMITS.upload.windowMs);
  const { id } = await ctx.params;
  const runner = await requireRunner(req);
  const rec = await ownSelfRecord(runner.id, Number(id));
  const form = await req.formData().catch(() => null);
  const file = form?.get("photo");
  if (!(file instanceof File)) throw new ApiError(400, "bad_request", "ต้องแนบไฟล์รูปในฟิลด์ photo");
  return ok({ record: toRecordDto(await addPhoto(rec, file)) }, { status: 201 });
});

// DELETE { path } — ลบรูป
export const DELETE = handler(async (req, ctx: Ctx) => {
  const { id } = await ctx.params;
  const runner = await requireRunner(req);
  const rec = await ownSelfRecord(runner.id, Number(id));
  const { path } = await parseBody(req, z.object({ path: z.string().min(1) }));
  return ok({ record: toRecordDto(await removePhoto(rec, path)) });
});
