import { z } from "zod";
import { ApiError, handler, ok } from "@/lib/api";
import { loadOps, loadOpsView } from "@/lib/ops-api";
import { parseBody } from "@/lib/validation";
import { deleteDelivery, markDelivery } from "@/services/ops-plan";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string; did: string }> };
const didOf = (s: string) => {
  const n = Number(s);
  if (!Number.isInteger(n) || n <= 0) throw new ApiError(404, "not_found", "ไม่พบรายการ");
  return n;
};

// PATCH { delivered?, by?, qtySent?, note? } — ติ๊กส่งถึง (ผู้จัด/ผู้ควบคุม)
export const PATCH = handler(async (req, ctx: Ctx) => {
  const { id, did } = await ctx.params;
  const { event, teams } = await loadOpsView(req, id, "supply");
  const body = await parseBody(
    req,
    z.object({ delivered: z.boolean().optional(), by: z.string().max(60).nullable().optional(), qtySent: z.number().min(0).max(1_000_000).nullable().optional(), note: z.string().max(200).nullable().optional() }),
  );
  return ok({ delivery: await markDelivery(event.id, didOf(did), body, teams) });
});

export const DELETE = handler(async (req, ctx: Ctx) => {
  const { id, did } = await ctx.params;
  const { event } = await loadOps(req, id, "plan");
  await deleteDelivery(event.id, didOf(did));
  return ok({ deleted: true });
});
