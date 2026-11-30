import { handler, ok } from "@/lib/api";
import { listRunnersForAdmin, requireAdmin } from "@/services/admin";
import { requireRunner } from "@/services/sessions";

export const dynamic = "force-dynamic";

// GET /api/v1/admin/runners?q= — รายชื่อนักวิ่ง (ค้นหา handle/ชื่อ/Runner ID/อีเมล)
export const GET = handler(async (req) => {
  const runner = await requireRunner(req);
  requireAdmin(runner);
  const q = new URL(req.url).searchParams.get("q") ?? undefined;
  return ok({ runners: await listRunnersForAdmin(q) });
});
