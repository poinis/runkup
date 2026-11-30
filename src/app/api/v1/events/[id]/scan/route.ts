import { z } from "zod";
import { ApiError, handler, ok } from "@/lib/api";
import { verifyQr } from "@/lib/qr";
import { parseBody } from "@/lib/validation";
import { getEventByIdOrSlug, roleOf } from "@/services/events";
import { toDistanceDto } from "@/services/race";
import { distanceOf } from "@/services/race-registration";
import { getRegistration, toRegistrationDto } from "@/services/registrations";
import { getRunnerById } from "@/services/runners";
import { requireRunner } from "@/services/sessions";

export const dynamic = "force-dynamic";

// POST /api/v1/events/:id/scan { qr } — staff สแกน e-BIB → คืน registration ของงานนี้
export const POST = handler(async (req, ctx: { params: Promise<{ id: string }> }) => {
  const { id } = await ctx.params;
  const staff = await requireRunner(req);
  const event = await getEventByIdOrSlug(id);
  if (!event) throw new ApiError(404, "not_found", "ไม่พบงาน");
  const role = await roleOf(event.id, staff.id);
  if (!role && !staff.isAdmin) throw new ApiError(403, "forbidden", "เฉพาะทีมงานของงานนี้");
  const { qr } = await parseBody(req, z.object({ qr: z.string().min(1).max(100) }));
  const regId = verifyQr(qr);
  if (!regId) throw new ApiError(400, "invalid_qr", "QR ไม่ถูกต้อง");
  const reg = await getRegistration(regId);
  if (!reg || reg.eventId !== event.id) throw new ApiError(404, "not_found", "QR นี้ไม่ใช่ของงานนี้");
  const [runner, distance] = await Promise.all([getRunnerById(reg.runnerId), distanceOf(reg)]);
  return ok({
    registration: toRegistrationDto(reg, event, runner ? { handle: runner.handle, nickname: runner.nickname, runnerId: runner.runnerId, fullName: runner.fullName } : undefined, distance ? toDistanceDto(distance) : null),
  });
});
