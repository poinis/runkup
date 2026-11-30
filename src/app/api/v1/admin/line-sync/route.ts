import { handler, ok } from "@/lib/api";
import { requireAdmin } from "@/services/admin";
import { refreshAllLineProfiles } from "@/services/line-auth";
import { requireRunner } from "@/services/sessions";

export const dynamic = "force-dynamic";

// POST — ดึงโปรไฟล์ LINE ล่าสุดของทุกคนที่ผูก LINE (ผ่าน Messaging API)
export const POST = handler(async (req) => {
  requireAdmin(await requireRunner(req));
  return ok(await refreshAllLineProfiles());
});
