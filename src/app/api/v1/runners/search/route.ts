import { handler, ok } from "@/lib/api";
import { runnerFromToken, tokenFromRequest } from "@/services/sessions";
import { isFollowing, searchRunners } from "@/services/social";

export const dynamic = "force-dynamic";

// GET /api/v1/runners/search?q= — ค้นหานักวิ่งจาก handle / ชื่อเล่น / ชื่อ / Runner ID (ไม่รวมคนที่ซ่อนโปรไฟล์)
export const GET = handler(async (req) => {
  const q = new URL(req.url).searchParams.get("q") ?? "";
  const viewer = await runnerFromToken(await tokenFromRequest(req));
  const found = await searchRunners(q);
  const withFollow = await Promise.all(found.map(async (r) => ({ ...r, isFollowing: await isFollowing(viewer?.id, r.id), isSelf: viewer?.id === r.id })));
  return ok({ runners: withFollow });
});
