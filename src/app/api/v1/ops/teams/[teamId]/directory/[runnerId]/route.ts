import { handler, ok } from "@/lib/api";
import { addDirectoryToPool } from "@/services/ops-directory";
import { requireTeam } from "@/services/ops-teams";
import { requireRunner } from "@/services/sessions";

export const dynamic = "force-dynamic";

// POST — เพิ่มอาสาจากรายชื่อเข้าคลังทีม
export const POST = handler(async (req, ctx: { params: Promise<{ teamId: string; runnerId: string }> }) => {
  const { teamId, runnerId } = await ctx.params;
  const { team } = await requireTeam(Number(teamId), await requireRunner(req));
  await addDirectoryToPool(team.id, Number(runnerId));
  return ok({ done: true }, { status: 201 });
});
