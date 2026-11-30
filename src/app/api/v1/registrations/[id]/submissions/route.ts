import { ApiError, handler, ok } from "@/lib/api";
import { LIMITS, rateLimit } from "@/lib/rate-limit";
import { eventOf } from "@/services/race-registration";
import { getRegistration } from "@/services/registrations";
import { requireRunner } from "@/services/sessions";
import { createSubmission, listSubmissions, toSubmissionDto } from "@/services/virtual";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

// POST multipart { photo, distanceM, durationSec?, note? } — Runner ส่งหลักฐาน Virtual Run
export const POST = handler(async (req, ctx: Ctx) => {
  rateLimit(req, "upload", LIMITS.upload.limit, LIMITS.upload.windowMs);
  const { id } = await ctx.params;
  const runner = await requireRunner(req);
  const reg = await getRegistration(Number(id));
  if (!reg || reg.runnerId !== runner.id) throw new ApiError(404, "not_found", "ไม่พบการสมัคร");
  const form = await req.formData().catch(() => null);
  const file = form?.get("photo");
  if (!(file instanceof File)) throw new ApiError(400, "bad_request", "ต้องแนบภาพหลักฐานในฟิลด์ photo");
  const distanceM = Number(form?.get("distanceM"));
  if (!Number.isInteger(distanceM) || distanceM < 100 || distanceM > 1_000_000) throw new ApiError(400, "bad_request", "ระยะไม่ถูกต้อง");
  const durationRaw = form?.get("durationSec");
  const durationSec = durationRaw ? Number(durationRaw) : null;
  if (durationSec !== null && (!Number.isInteger(durationSec) || durationSec <= 0)) throw new ApiError(400, "bad_request", "เวลาไม่ถูกต้อง");
  const note = form?.get("note") ? String(form.get("note")).slice(0, 300) : null;
  const event = await eventOf(reg);
  const sub = await createSubmission(event, reg, { file, distanceM, durationSec, note });
  return ok({ submission: toSubmissionDto(sub) }, { status: 201 });
});

export const GET = handler(async (req, ctx: Ctx) => {
  const { id } = await ctx.params;
  const runner = await requireRunner(req);
  const reg = await getRegistration(Number(id));
  if (!reg || reg.runnerId !== runner.id) throw new ApiError(404, "not_found", "ไม่พบการสมัคร");
  return ok({ submissions: (await listSubmissions(reg.id)).map(toSubmissionDto) });
});
