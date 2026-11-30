import { ApiError, handler, ok } from "@/lib/api";
import { getRunnerByHandle } from "@/services/runners";
import { listFollowers, listFollowing } from "@/services/social";

export const dynamic = "force-dynamic";

// GET /api/v1/runners/:handle/followers?dir=followers|following
export const GET = handler(async (req, ctx: { params: Promise<{ handle: string }> }) => {
  const { handle } = await ctx.params;
  const r = await getRunnerByHandle(handle.replace(/^@/, ""));
  if (!r || r.profileHidden) throw new ApiError(404, "not_found", "ไม่พบนักวิ่ง");
  const dir = new URL(req.url).searchParams.get("dir") === "following" ? "following" : "followers";
  const runners = dir === "following" ? await listFollowing(r.id) : await listFollowers(r.id);
  return ok({ dir, runners });
});
