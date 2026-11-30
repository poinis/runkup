import { ApiError, handler, ok } from "@/lib/api";
import { LIMITS, rateLimit } from "@/lib/rate-limit";
import { distanceOf, eventOf } from "@/services/race-registration";
import { getRegistration, toRegistrationDto } from "@/services/registrations";
import { toDistanceDto } from "@/services/race";
import { listSlips, toSlipDto, uploadSlip } from "@/services/slips";
import { requireRunner } from "@/services/sessions";

export const dynamic = "force-dynamic";

// POST multipart "slip" — Runner แนบสลิปของตัวเอง
export const POST = handler(async (req, ctx: { params: Promise<{ id: string }> }) => {
  rateLimit(req, "upload", LIMITS.upload.limit, LIMITS.upload.windowMs);
  const { id } = await ctx.params;
  const runner = await requireRunner(req);
  const reg = await getRegistration(Number(id));
  if (!reg || reg.runnerId !== runner.id) throw new ApiError(404, "not_found", "ไม่พบการสมัคร");
  const form = await req.formData().catch(() => null);
  const file = form?.get("slip");
  if (!(file instanceof File)) throw new ApiError(400, "bad_request", "ต้องแนบไฟล์รูปในฟิลด์ slip");
  const updated = await uploadSlip(reg, file);
  const [event, d, slips] = await Promise.all([eventOf(updated), distanceOf(updated), listSlips(updated.id)]);
  return ok({ registration: { ...toRegistrationDto(updated, event, undefined, d ? toDistanceDto(d) : null), slips: slips.map(toSlipDto) } }, { status: 201 });
});
