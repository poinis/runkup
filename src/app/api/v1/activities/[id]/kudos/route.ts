import { ApiError, handler, ok } from "@/lib/api";
import { canViewActivity, getActivity } from "@/services/activities";
import { getRunnerById } from "@/services/runners";
import { requireRunner } from "@/services/sessions";
import { giveKudos, kudosFor, kudosRunners, pushInbox, removeKudos } from "@/services/social";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

async function visibleActivity(id: number, viewerId: number) {
  const a = await getActivity(id);
  if (!a) throw new ApiError(404, "not_found", "ไม่พบการซ้อมนี้");
  const owner = await getRunnerById(a.runnerId);
  if (!owner || !canViewActivity(a, viewerId, owner.profileHidden)) throw new ApiError(404, "not_found", "ไม่พบการซ้อมนี้");
  return a;
}

// GET — รายชื่อคนที่ปรบมือ
export const GET = handler(async (req, ctx: Ctx) => {
  const { id } = await ctx.params;
  return ok({ runners: await kudosRunners(Number(id)) });
});

// POST — ปรบมือ (ครั้งเดียวต่อคน)
export const POST = handler(async (req, ctx: Ctx) => {
  const { id } = await ctx.params;
  const me = await requireRunner(req);
  const a = await visibleActivity(Number(id), me.id);
  await giveKudos(a.id, me.id);
  await pushInbox({ runnerId: a.runnerId, type: "kudos", actorId: me.id, activityId: a.id });
  return ok((await kudosFor([a.id], me.id)).get(a.id));
});

export const DELETE = handler(async (req, ctx: Ctx) => {
  const { id } = await ctx.params;
  const me = await requireRunner(req);
  const a = await visibleActivity(Number(id), me.id);
  await removeKudos(a.id, me.id);
  return ok((await kudosFor([a.id], me.id)).get(a.id));
});
