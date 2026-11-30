import { ApiError, handler, ok } from "@/lib/api";
import { signQr } from "@/lib/qr";
import { distanceOf, eventOf } from "@/services/race-registration";
import { getRegistration } from "@/services/registrations";
import { requireRunner } from "@/services/sessions";

export const dynamic = "force-dynamic";

// GET /api/v1/registrations/:id/ebib — e-BIB ของเจ้าของ (เฉพาะ confirmed)
export const GET = handler(async (req, ctx: { params: Promise<{ id: string }> }) => {
  const { id } = await ctx.params;
  const runner = await requireRunner(req);
  const reg = await getRegistration(Number(id));
  if (!reg || reg.runnerId !== runner.id) throw new ApiError(404, "not_found", "ไม่พบการสมัคร");
  if (reg.status !== "confirmed" || !reg.bibNumber) throw new ApiError(409, "not_confirmed", "e-BIB จะพร้อมเมื่อการสมัครยืนยันแล้ว");
  const [event, distance] = await Promise.all([eventOf(reg), distanceOf(reg)]);
  return ok({
    ebib: {
      registrationId: reg.id,
      bibNumber: reg.bibNumber,
      nickname: runner.nickname,
      fullName: runner.fullName,
      runnerId: runner.runnerId,
      distance: distance?.label ?? "",
      eventTitle: event.title,
      startsAt: event.startsAt,
      shirtSize: reg.shirtSize,
      kitReceivedAt: reg.kitReceivedAt,
      checkedInAt: reg.checkedInAt,
      qr: signQr(reg.id),
    },
  });
});
