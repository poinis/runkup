import { handler, ok } from "@/lib/api";
import { rateLimit } from "@/lib/rate-limit";
import { listDirectory } from "@/services/ops-directory";
import { requireTeam } from "@/services/ops-teams";
import { requireRunner } from "@/services/sessions";

export const dynamic = "force-dynamic";

// GET ?q=&province=&page= — อาสาทั้งระบบที่ยินยอมแสดงโปรไฟล์ (เฉพาะทีมงานของทีมอาสา)
export const GET = handler(async (req, ctx: { params: Promise<{ teamId: string }> }) => {
  rateLimit(req, "directory", 120, 10 * 60_000);
  const { team } = await requireTeam(Number((await ctx.params).teamId), await requireRunner(req));
  const u = new URL(req.url);
  return ok(await listDirectory(team.id, { q: u.searchParams.get("q") ?? undefined, province: u.searchParams.get("province") ?? undefined, page: Number(u.searchParams.get("page")) || 0 }));
});
