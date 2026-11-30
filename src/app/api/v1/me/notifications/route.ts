import { handler, ok } from "@/lib/api";
import { listMyNotifications } from "@/services/notifications";
import { requireRunner } from "@/services/sessions";

export const dynamic = "force-dynamic";

// GET /api/v1/me/notifications — ประวัติแจ้งเตือนของฉัน (ล่าสุดก่อน)
export const GET = handler(async (req) => {
  const runner = await requireRunner(req);
  return ok({ notifications: await listMyNotifications(runner.id) });
});
