import { handler, ok } from "@/lib/api";
import { listAudit, requireAdmin } from "@/services/admin";
import { requireRunner } from "@/services/sessions";

export const dynamic = "force-dynamic";

export const GET = handler(async (req) => {
  const runner = await requireRunner(req);
  requireAdmin(runner);
  return ok({ actions: await listAudit() });
});
