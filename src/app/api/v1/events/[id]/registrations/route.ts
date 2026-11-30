import { z } from "zod";
import { ApiError, handler, ok } from "@/lib/api";
import { LIMITS, rateLimit } from "@/lib/rate-limit";

import { parseBody } from "@/lib/validation";
import { canView, getEventByIdOrSlug, roleOf } from "@/services/events";
import { distanceOf, registerForRace } from "@/services/race-registration";
import { toDistanceDto } from "@/services/race";
import { listEventRegistrations, registerFree, toRegistrationDto } from "@/services/registrations";
import { upsertPrivate } from "@/services/runners";
import { requireRunner } from "@/services/sessions";
import { notifyRegistrationCreated } from "@/services/notifications";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

const nullableStr = (max: number) => z.string().trim().max(max).nullable().optional();
const raceBodySchema = z.object({
  distanceId: z.number().int().positive().optional(),
  addonIds: z.array(z.number().int().positive()).max(20).optional(),
  shirtSize: nullableStr(10),
  // กรอกฟิลด์อ่อนไหวที่งานต้องใช้พร้อมสมัครได้เลย
  private: z
    .object({
      nationalId: z.string().trim().regex(/^\d{13}$/).nullable().optional(),
      bloodType: nullableStr(5),
      emergencyName: nullableStr(100),
      emergencyPhone: nullableStr(20),
    })
    .optional(),
});

// POST /api/v1/events/:id/registrations — สมัครงาน (Meetup/Race ฟรี → confirmed; Race เก็บเงิน → pending_payment)
export const POST = handler(async (req, ctx: Ctx) => {
  rateLimit(req, "registration", LIMITS.registration.limit, LIMITS.registration.windowMs);
  const { id } = await ctx.params;
  const runner = await requireRunner(req);
  const event = await getEventByIdOrSlug(id);
  const role = event ? await roleOf(event.id, runner.id) : null;
  if (!event || !canView(event, role)) throw new ApiError(404, "not_found", "ไม่พบงาน");

  if (event.type !== "race") {
    const reg = await registerFree(event, runner);
    await notifyRegistrationCreated(reg, event, null);
    return ok({ registration: toRegistrationDto(reg, event) }, { status: 201 });
  }

  const body = await parseBody(req, raceBodySchema);
  if (!body.distanceId) throw new ApiError(400, "bad_request", "กรุณาเลือกระยะ");
  if (body.private) await upsertPrivate(runner.id, body.private);
  const reg = await registerForRace(event, runner, { distanceId: body.distanceId, addonIds: body.addonIds, shirtSize: body.shirtSize });
  const d = await distanceOf(reg);
  await notifyRegistrationCreated(reg, event, d?.label ?? null);
  return ok({ registration: toRegistrationDto(reg, event, undefined, d ? toDistanceDto(d) : null) }, { status: 201 });
});

// GET /api/v1/events/:id/registrations?status= — organizer/staff ดูรายชื่อ
export const GET = handler(async (req, ctx: Ctx) => {
  const { id } = await ctx.params;
  const runner = await requireRunner(req);
  const event = await getEventByIdOrSlug(id);
  if (!event) throw new ApiError(404, "not_found", "ไม่พบงาน");
  const role = await roleOf(event.id, runner.id);
  if (!role && !runner.isAdmin) throw new ApiError(403, "forbidden", "เฉพาะทีมงานของงานนี้");
  const url = new URL(req.url);
  const status = url.searchParams.get("status") ?? undefined;
  const q = url.searchParams.get("q") ?? undefined;
  return ok({ registrations: await listEventRegistrations(event.id, status, q) });
});
