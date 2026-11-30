import { ApiError, handler, ok } from "@/lib/api";
import { manualActivitySchema } from "@/lib/activity-schemas";
import { LIMITS, rateLimit } from "@/lib/rate-limit";
import { parseBody } from "@/lib/validation";
import { activityTotals, createActivityFromFile, createManualActivity, listActivities, toActivityDto, weekStats } from "@/services/activities";
import { requireRunner } from "@/services/sessions";
import { kudosFor } from "@/services/social";

export const dynamic = "force-dynamic";

// GET /api/v1/me/activities — การซ้อมของฉัน + สรุปสัปดาห์นี้
export const GET = handler(async (req) => {
  const runner = await requireRunner(req);
  const url = new URL(req.url);
  const limit = Number(url.searchParams.get("limit") ?? 50);
  const offset = Number(url.searchParams.get("offset") ?? 0);
  const [rows, week, totals] = await Promise.all([listActivities(runner.id, { limit, offset }), weekStats(runner.id, false), activityTotals(runner.id, false)]);
  const social = await kudosFor(rows.map((a) => a.id), runner.id);
  return ok({ activities: rows.map((a) => ({ ...toActivityDto(a), ...social.get(a.id) })), week, totals });
});

// POST /api/v1/me/activities
//  - multipart: file (GPX/TCX/FIT) + title? note? visibility?  → อ่านไฟล์แล้วบันทึก
//  - JSON: { title, startedAt, distanceM, movingTimeSec, note?, visibility? } → กรอกเอง
export const POST = handler(async (req) => {
  const runner = await requireRunner(req);
  const ct = req.headers.get("content-type") ?? "";
  if (ct.includes("multipart/form-data")) {
    rateLimit(req, "upload", LIMITS.upload.limit, LIMITS.upload.windowMs);
    const form = await req.formData().catch(() => null);
    const file = form?.get("file");
    if (!(file instanceof File)) throw new ApiError(400, "bad_request", "ต้องแนบไฟล์ GPX/TCX/FIT ในฟิลด์ file");
    const vis = form?.get("visibility");
    const a = await createActivityFromFile(runner.id, file, {
      title: typeof form?.get("title") === "string" ? String(form.get("title")) : null,
      note: typeof form?.get("note") === "string" ? String(form.get("note")) : null,
      visibility: vis === "private" ? "private" : "public",
    });
    return ok({ activity: toActivityDto(a, { withTrack: true }) }, { status: 201 });
  }
  const body = await parseBody(req, manualActivitySchema);
  const a = await createManualActivity(runner.id, body);
  return ok({ activity: toActivityDto(a, { withTrack: true }) }, { status: 201 });
});
