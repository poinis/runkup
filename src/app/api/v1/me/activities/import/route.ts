import { ApiError, handler, ok } from "@/lib/api";
import { manualActivitySchema } from "@/lib/activity-schemas";
import { LIMITS, rateLimit } from "@/lib/rate-limit";
import { createActivityFromFile, createManualActivity, externalIdsStatus, toActivityDto } from "@/services/activities";
import { requireRunner } from "@/services/sessions";

export const dynamic = "force-dynamic";

const SOURCE = "strava";
const clip = (v: FormDataEntryValue | null, n: number) => (typeof v === "string" && v.trim() ? v.trim().slice(0, n) : null);

// POST /api/v1/me/activities/import — นำเข้ากิจกรรมจากไฟล์ส่งออกของ Strava ทีละรายการ (multipart)
//   stravaId (ตัวเลข, ใช้กันซ้ำร่วมกับ Strava sync), visibility, title?, note?
//   มีไฟล์: file (GPX/TCX/FIT ที่แตก .gz แล้ว)
//   ไม่มีไฟล์ (กิจกรรมที่กรอกเองบน Strava): startedAt, distanceM, movingTimeSec
// ผล: { status: "imported", activity } | { status: "duplicate" } (มีในบัญชีนี้แล้ว)
export const POST = handler(async (req) => {
  const runner = await requireRunner(req);
  rateLimit(req, "import", LIMITS.import.limit, LIMITS.import.windowMs);
  const form = await req.formData().catch(() => null);
  if (!form) throw new ApiError(400, "bad_request", "ต้องส่งแบบ multipart/form-data");

  const stravaId = String(form.get("stravaId") ?? "").trim();
  if (!/^\d{1,20}$/.test(stravaId)) throw new ApiError(400, "bad_request", "stravaId ไม่ถูกต้อง");
  const visibility = form.get("visibility") === "public" ? "public" : "private";
  const title = clip(form.get("title"), 120);
  const note = clip(form.get("note"), 500);

  const status = await externalIdsStatus(runner.id, SOURCE, [stravaId]);
  if (status.mine.length) return ok({ status: "duplicate" });
  if (status.others.length) throw new ApiError(409, "taken", "กิจกรรม Strava นี้อยู่ในบัญชี RunKup อื่นแล้ว");

  const external = { source: SOURCE, id: stravaId };
  try {
    const file = form.get("file");
    const a =
      file instanceof File
        ? await createActivityFromFile(runner.id, file, { title, note, visibility, external })
        : await createManualActivity(
            runner.id,
            manualActivitySchema.parse({
              title: title ?? "การซ้อมจาก Strava",
              startedAt: form.get("startedAt"),
              distanceM: Math.round(Number(form.get("distanceM"))),
              movingTimeSec: Math.round(Number(form.get("movingTimeSec"))),
              note,
              visibility,
            }),
            external,
          );
    return ok({ status: "imported", activity: toActivityDto(a) }, { status: 201 });
  } catch (e) {
    if (e instanceof ApiError && e.code === "duplicate") return ok({ status: "duplicate" });
    if (e instanceof Error && e.name === "ZodError") throw new ApiError(400, "bad_request", "ข้อมูลระยะ/เวลา/วันที่ไม่ครบ");
    throw e;
  }
});
