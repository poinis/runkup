import { ApiError, handler, ok } from "@/lib/api";
import { activityTotals, listActivities, toActivityDto, weekStats } from "@/services/activities";
import { getRunnerByHandle } from "@/services/runners";
import { runnerFromToken, tokenFromRequest } from "@/services/sessions";
import { kudosFor } from "@/services/social";

export const dynamic = "force-dynamic";

// GET /api/v1/runners/:handle/activities — การซ้อมสาธารณะของนักวิ่ง (เจ้าของเห็นทั้งหมด)
export const GET = handler(async (req, ctx: { params: Promise<{ handle: string }> }) => {
  const { handle } = await ctx.params;
  const runner = await getRunnerByHandle(handle.replace(/^@/, ""));
  if (!runner) throw new ApiError(404, "not_found", "ไม่พบนักวิ่ง");
  const viewer = await runnerFromToken(await tokenFromRequest(req));
  const isOwner = viewer?.id === runner.id;
  if (runner.profileHidden && !isOwner) return ok({ hidden: true, activities: [], week: null, totals: null });
  const url = new URL(req.url);
  const limit = Number(url.searchParams.get("limit") ?? 30);
  const offset = Number(url.searchParams.get("offset") ?? 0);
  const [rows, week, totals] = await Promise.all([
    listActivities(runner.id, { publicOnly: !isOwner, limit, offset }),
    weekStats(runner.id, !isOwner),
    activityTotals(runner.id, !isOwner),
  ]);
  const social = await kudosFor(rows.map((a) => a.id), viewer?.id);
  return ok({ hidden: false, activities: rows.map((a) => ({ ...toActivityDto(a), ...social.get(a.id) })), week, totals });
});
