import { handler, ok } from "@/lib/api";
import { loadOps } from "@/lib/ops-api";
import { generateDeliveries, listDeliveries } from "@/services/ops-plan";

export const dynamic = "force-dynamic";

// POST — สร้าง/อัปเดตใบส่งของจากสูตร (ไม่แตะรายการที่ส่งถึงแล้วและรายการที่เพิ่มเอง)
export const POST = handler(async (req, ctx: { params: Promise<{ id: string }> }) => {
  const { id } = await ctx.params;
  const { event } = await loadOps(req, id, "plan");
  const created = await generateDeliveries(event);
  return ok({ created, ...(await listDeliveries(event.id)) });
});
