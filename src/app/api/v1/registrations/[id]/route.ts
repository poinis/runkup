import { ApiError, handler, ok } from "@/lib/api";
import { getOrganizer, roleOf, toEventDto } from "@/services/events";
import { toDistanceDto } from "@/services/race";
import { distanceOf, eventOf } from "@/services/race-registration";
import { getRegistration, toRegistrationDto } from "@/services/registrations";
import { requireRunner } from "@/services/sessions";
import { listSlips, toSlipDto } from "@/services/slips";

export const dynamic = "force-dynamic";

// GET /api/v1/registrations/:id — รายละเอียดการสมัคร (เจ้าของ หรือทีมงาน) + ข้อมูลการชำระเงิน
export const GET = handler(async (req, ctx: { params: Promise<{ id: string }> }) => {
  const { id } = await ctx.params;
  const runner = await requireRunner(req);
  const reg = await getRegistration(Number(id));
  if (!reg) throw new ApiError(404, "not_found", "ไม่พบการสมัคร");
  const event = await eventOf(reg);
  const role = await roleOf(event.id, runner.id);
  if (reg.runnerId !== runner.id && !role && !runner.isAdmin) throw new ApiError(403, "forbidden", "ไม่มีสิทธิ์ดูการสมัครนี้");
  const [distance, slips] = await Promise.all([distanceOf(reg), listSlips(reg.id)]);
  return ok({
    registration: { ...toRegistrationDto(reg, event), distance: distance ? toDistanceDto(distance) : null, addons: reg.addonsSnapshot, slips: slips.map(toSlipDto) },
    event: toEventDto(event, await getOrganizer(event.id)),
    payment:
      reg.totalAmount > 0
        ? { bankName: event.bankName, bankAccount: event.bankAccount, bankAccountName: event.bankAccountName, contactPhone: event.contactPhone, amount: reg.totalAmount }
        : null,
  });
});
