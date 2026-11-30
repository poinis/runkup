import { handler, ok } from "@/lib/api";
import { listApprovals, requireAdmin } from "@/services/admin";
import { requireRunner } from "@/services/sessions";

export const dynamic = "force-dynamic";

// GET /api/v1/admin/approvals — คิว Race เก็บเงินที่รออนุมัติ
export const GET = handler(async (req) => {
  const runner = await requireRunner(req);
  requireAdmin(runner);
  return ok({ events: await listApprovals() });
});
