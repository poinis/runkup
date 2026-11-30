import { ApiError, handler, ok } from "@/lib/api";
import { LIMITS, rateLimit } from "@/lib/rate-limit";
import { removeAvatar, setAvatar, toRunnerDto } from "@/services/runners";
import { requireRunner } from "@/services/sessions";

export const dynamic = "force-dynamic";

// POST multipart "avatar" — ตั้งรูปโปรไฟล์ (แทนที่ของเดิม)
export const POST = handler(async (req) => {
  rateLimit(req, "upload", LIMITS.upload.limit, LIMITS.upload.windowMs);
  const runner = await requireRunner(req);
  const form = await req.formData().catch(() => null);
  const file = form?.get("avatar");
  if (!(file instanceof File)) throw new ApiError(400, "bad_request", "ต้องแนบไฟล์รูปในฟิลด์ avatar");
  return ok({ runner: toRunnerDto(await setAvatar(runner, file)) });
});

export const DELETE = handler(async (req) => {
  const runner = await requireRunner(req);
  return ok({ runner: toRunnerDto(await removeAvatar(runner)) });
});
