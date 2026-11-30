import { handler, ok } from "@/lib/api";
import { loadOps } from "@/lib/ops-api";
import { setTeamInvite } from "@/services/ops-teams";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

// POST — ออกรหัสเชิญทีมอาสา (ใช้รหัสเดิมถ้ามี) · DELETE — ยกเลิกรหัส (ทีมที่ผูกแล้วยังอยู่)
export const POST = handler(async (req, ctx: Ctx) => {
  const { event } = await loadOps(req, (await ctx.params).id, "plan");
  return ok({ code: await setTeamInvite(event, true) });
});

export const DELETE = handler(async (req, ctx: Ctx) => {
  const { event } = await loadOps(req, (await ctx.params).id, "plan");
  return ok({ code: await setTeamInvite(event, false) });
});
