import { handler, ok } from "@/lib/api";
import { loadOps } from "@/lib/ops-api";
import { opsOverview } from "@/services/ops";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

// GET /api/v1/ops/events/:id — ภาพรวม Ops Room (ผู้จัดเห็นแม้ยังไม่เปิด; ผู้ควบคุมต้องรอผู้จัดเปิด)
export const GET = handler(async (req, ctx: Ctx) => {
  const { id } = await ctx.params;
  const { event, access } = await loadOps(req, id, "plan").catch(async (e) => {
    // ไม่ใช่ผู้จัด → ลองสิทธิ์ผู้ควบคุม (ต้องเปิดแล้ว)
    if (e?.status === 403) return loadOps(req, id, "view");
    throw e;
  });
  return ok(await opsOverview(event, access));
});
