import { z } from "zod";
import { ApiError, handler, ok } from "@/lib/api";
import { LIMITS, rateLimit } from "@/lib/rate-limit";
import { parseBody } from "@/lib/validation";
import { canViewActivity, getActivity } from "@/services/activities";
import { getRunnerById } from "@/services/runners";
import { requireRunner, runnerFromToken, tokenFromRequest } from "@/services/sessions";
import { addComment, deleteComment, listComments, pushInbox } from "@/services/social";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

async function visibleActivity(id: number, viewerId: number | null) {
  const a = await getActivity(id);
  if (!a) throw new ApiError(404, "not_found", "ไม่พบการซ้อมนี้");
  const owner = await getRunnerById(a.runnerId);
  if (!owner || !canViewActivity(a, viewerId, owner.profileHidden)) throw new ApiError(404, "not_found", "ไม่พบการซ้อมนี้");
  return a;
}

// GET — รายการความเห็น (ใครเห็นการซ้อมได้ก็อ่านได้)
export const GET = handler(async (req, ctx: Ctx) => {
  const { id } = await ctx.params;
  const viewer = await runnerFromToken(await tokenFromRequest(req));
  const a = await visibleActivity(Number(id), viewer?.id ?? null);
  return ok({ comments: await listComments(a.id) });
});

// POST { body } — แสดงความเห็น → แจ้งเจ้าของ
export const POST = handler(async (req, ctx: Ctx) => {
  rateLimit(req, "registration", LIMITS.registration.limit, LIMITS.registration.windowMs);
  const { id } = await ctx.params;
  const me = await requireRunner(req);
  const a = await visibleActivity(Number(id), me.id);
  const { body } = await parseBody(req, z.object({ body: z.string().min(1).max(500) }));
  const c = await addComment(a.id, me.id, body);
  await pushInbox({ runnerId: a.runnerId, type: "comment", actorId: me.id, activityId: a.id, commentId: c.id });
  return ok({ comment: c }, { status: 201 });
});

// DELETE { commentId } — ลบ (เจ้าของความเห็น หรือเจ้าของการซ้อม)
export const DELETE = handler(async (req, ctx: Ctx) => {
  const { id } = await ctx.params;
  const me = await requireRunner(req);
  await visibleActivity(Number(id), me.id);
  const { commentId } = await parseBody(req, z.object({ commentId: z.number().int() }));
  await deleteComment(commentId, me.id);
  return ok({ deleted: true });
});
