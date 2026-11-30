import { ApiError, handler, ok } from "@/lib/api";
import { requireRunner } from "@/services/sessions";
import { stravaLinkOf, syncStrava, toStravaDto, unlinkStrava } from "@/services/strava";

export const dynamic = "force-dynamic";

// GET /api/v1/me/strava — สถานะการเชื่อม
export const GET = handler(async (req) => {
  const runner = await requireRunner(req);
  return ok({ strava: toStravaDto(await stravaLinkOf(runner.id)) });
});

// POST /api/v1/me/strava — ซิงก์ตอนนี้
export const POST = handler(async (req) => {
  const runner = await requireRunner(req);
  const link = await stravaLinkOf(runner.id);
  if (!link) throw new ApiError(404, "not_found", "ยังไม่ได้เชื่อม Strava");
  const r = await syncStrava(link);
  return ok({ ...r, strava: toStravaDto(await stravaLinkOf(runner.id)) });
});

// DELETE — ถอด Strava (กิจกรรมที่นำเข้าแล้วยังอยู่)
export const DELETE = handler(async (req) => {
  const runner = await requireRunner(req);
  await unlinkStrava(runner.id);
  return ok({ strava: { linked: false } });
});
