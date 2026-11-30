import { ApiError, handler, ok } from "@/lib/api";
import { computeStats, listRecords, toRecordDto } from "@/services/records";
import { getRunnerByHandle, toPublicRunnerDto } from "@/services/runners";
import { runnerFromToken, tokenFromRequest } from "@/services/sessions";
import { followCounts, isFollowing } from "@/services/social";

export const dynamic = "force-dynamic";

// โปรไฟล์สาธารณะ: ข้อมูลพื้นฐาน + สถิติ + ประวัติ (ซ่อนได้)
export const GET = handler(async (req, ctx: { params: Promise<{ handle: string }> }) => {
  const { handle } = await ctx.params;
  const runner = await getRunnerByHandle(handle.replace(/^@/, ""));
  if (!runner) throw new ApiError(404, "not_found", "ไม่พบนักวิ่ง");
  if (runner.profileHidden) {
    return ok({ runner: { handle: runner.handle, nickname: runner.nickname, hidden: true }, stats: null, records: [] });
  }
  const viewer = await runnerFromToken(await tokenFromRequest(req));
  const [records, counts, following] = await Promise.all([listRecords(runner.id), followCounts(runner.id), isFollowing(viewer?.id, runner.id)]);
  return ok({ runner: toPublicRunnerDto(runner), stats: computeStats(records), records: records.map(toRecordDto), social: { ...counts, isFollowing: following, isSelf: viewer?.id === runner.id } });
});
