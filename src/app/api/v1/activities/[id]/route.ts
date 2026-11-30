import { ApiError, handler, ok } from "@/lib/api";
import { activityPatchSchema } from "@/lib/activity-schemas";
import { parseBody } from "@/lib/validation";
import { canViewActivity, deleteActivity, getActivity, ownActivity, toActivityDto, updateActivity } from "@/services/activities";
import { getRunnerById, toPublicRunnerDto } from "@/services/runners";
import { requireRunner, runnerFromToken, tokenFromRequest } from "@/services/sessions";
import { kudosFor } from "@/services/social";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

// GET /api/v1/activities/:id — เจ้าของ หรือ public (และเจ้าของไม่ซ่อนโปรไฟล์)
export const GET = handler(async (req, ctx: Ctx) => {
  const { id } = await ctx.params;
  const a = await getActivity(Number(id));
  if (!a) throw new ApiError(404, "not_found", "ไม่พบการซ้อมนี้");
  const [viewer, owner] = await Promise.all([runnerFromToken(await tokenFromRequest(req)), getRunnerById(a.runnerId)]);
  if (!owner || !canViewActivity(a, viewer?.id ?? null, owner.profileHidden)) throw new ApiError(404, "not_found", "ไม่พบการซ้อมนี้");
  const social = (await kudosFor([a.id], viewer?.id)).get(a.id);
  return ok({ activity: { ...toActivityDto(a, { withTrack: true }), ...social }, runner: toPublicRunnerDto(owner), isOwner: viewer?.id === a.runnerId });
});

export const PATCH = handler(async (req, ctx: Ctx) => {
  const { id } = await ctx.params;
  const runner = await requireRunner(req);
  const a = await ownActivity(runner.id, Number(id));
  const patch = await parseBody(req, activityPatchSchema);
  return ok({ activity: toActivityDto(await updateActivity(a, patch), { withTrack: true }) });
});

export const DELETE = handler(async (req, ctx: Ctx) => {
  const { id } = await ctx.params;
  const runner = await requireRunner(req);
  const a = await ownActivity(runner.id, Number(id));
  await deleteActivity(a);
  return ok({ deleted: true });
});
