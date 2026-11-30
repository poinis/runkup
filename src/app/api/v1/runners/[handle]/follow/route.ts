import { ApiError, handler, ok } from "@/lib/api";
import { getRunnerByHandle } from "@/services/runners";
import { requireRunner } from "@/services/sessions";
import { follow, followCounts, pushInbox, unfollow } from "@/services/social";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ handle: string }> };

async function target(handle: string) {
  const r = await getRunnerByHandle(handle.replace(/^@/, ""));
  if (!r || r.deletedAt) throw new ApiError(404, "not_found", "ไม่พบนักวิ่ง");
  return r;
}

// POST /api/v1/runners/:handle/follow — ติดตาม
export const POST = handler(async (req, ctx: Ctx) => {
  const { handle } = await ctx.params;
  const me = await requireRunner(req);
  const t = await target(handle);
  await follow(me.id, t.id);
  await pushInbox({ runnerId: t.id, type: "follow", actorId: me.id });
  return ok({ following: true, counts: await followCounts(t.id) });
});

// DELETE — เลิกติดตาม
export const DELETE = handler(async (req, ctx: Ctx) => {
  const { handle } = await ctx.params;
  const me = await requireRunner(req);
  const t = await target(handle);
  await unfollow(me.id, t.id);
  return ok({ following: false, counts: await followCounts(t.id) });
});
