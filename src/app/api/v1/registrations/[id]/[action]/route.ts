import { ApiError, handler, ok } from "@/lib/api";
import { roleOf } from "@/services/events";
import { markAttendance } from "@/services/records";
import { eventOf } from "@/services/race-registration";
import { getRegistration, markKitReceived, toRegistrationDto } from "@/services/registrations";
import { requireRunner } from "@/services/sessions";

export const dynamic = "force-dynamic";

// POST /api/v1/registrations/:id/kit | checkin — organizer/staff (idempotent)
export const POST = handler(async (req, ctx: { params: Promise<{ id: string; action: string }> }) => {
  const { id, action } = await ctx.params;
  const staff = await requireRunner(req);
  const reg = await getRegistration(Number(id));
  if (!reg) throw new ApiError(404, "not_found", "ไม่พบการสมัคร");
  const event = await eventOf(reg);
  const role = await roleOf(event.id, staff.id);
  if (!role && !staff.isAdmin) throw new ApiError(403, "forbidden", "เฉพาะทีมงานของงานนี้");
  if (reg.status !== "confirmed") throw new ApiError(409, "invalid_status", "การสมัครนี้ยังไม่ยืนยัน");

  if (action === "kit") {
    const updated = await markKitReceived(reg);
    return ok({ registration: toRegistrationDto(updated, event) });
  }
  if (action === "checkin") {
    await markAttendance(event, [reg.id]);
    const updated = (await getRegistration(reg.id))!;
    return ok({ registration: toRegistrationDto(updated, event) });
  }
  throw new ApiError(404, "not_found", "ไม่พบคำสั่ง");
});
