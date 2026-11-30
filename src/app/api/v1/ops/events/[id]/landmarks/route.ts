import { handler, ok } from "@/lib/api";
import { loadOps } from "@/lib/ops-api";
import { parseBody } from "@/lib/validation";
import { createLandmark, landmarkSchema, listLandmarks } from "@/services/ops-landmarks";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

export const GET = handler(async (req, ctx: Ctx) => {
  const { event } = await loadOps(req, (await ctx.params).id, "view");
  return ok({ landmarks: await listLandmarks(event.id) });
});

// POST — ปักแลนด์มาร์ก (ผู้จัด)
export const POST = handler(async (req, ctx: Ctx) => {
  const { event } = await loadOps(req, (await ctx.params).id, "plan");
  return ok({ landmark: await createLandmark(event.id, await parseBody(req, landmarkSchema)) }, { status: 201 });
});
