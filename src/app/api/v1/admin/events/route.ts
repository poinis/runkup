import { handler, ok } from "@/lib/api";
import { listEventsForAdmin, requireAdmin } from "@/services/admin";
import { requireRunner } from "@/services/sessions";

export const dynamic = "force-dynamic";

// GET /api/v1/admin/events?status= — ทุกงานทุกสถานะ
export const GET = handler(async (req) => {
  const runner = await requireRunner(req);
  requireAdmin(runner);
  const status = new URL(req.url).searchParams.get("status") ?? undefined;
  return ok({ events: await listEventsForAdmin(status) });
});
