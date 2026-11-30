import { handler, ok } from "@/lib/api";
import { listMyEvents } from "@/services/events";
import { requireRunner } from "@/services/sessions";

export const dynamic = "force-dynamic";

// งานที่ฉันเป็น organizer/staff ทุกสถานะ
export const GET = handler(async (req) => {
  const runner = await requireRunner(req);
  return ok({ events: await listMyEvents(runner.id) });
});
