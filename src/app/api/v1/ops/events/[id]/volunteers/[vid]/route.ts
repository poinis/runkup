import { z } from "zod";
import { ApiError, handler, ok } from "@/lib/api";
import { loadOps } from "@/lib/ops-api";
import { LIMITS, rateLimit } from "@/lib/rate-limit";
import { saveImage } from "@/lib/uploads";
import { parseBody } from "@/lib/validation";
import { approve, rateAndPay, reject, setPaySlip } from "@/services/ops-volunteer";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string; vid: string }> };
const vidOf = (s: string) => {
  const n = Number(s);
  if (!Number.isInteger(n) || n <= 0) throw new ApiError(404, "not_found", "ไม่พบใบสมัคร");
  return n;
};

const actionSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("approve"), stationId: z.number().int() }),
  z.object({ action: z.literal("reject"), reason: z.string().max(200).nullable().optional() }),
  z.object({
    action: z.literal("rate"),
    score: z.number().int().min(1).max(5).nullable().optional(),
    scoreNote: z.string().max(300).nullable().optional(),
    payAmount: z.number().int().min(0).max(100_000).nullable().optional(),
    paid: z.boolean().optional(),
  }),
]);

// PATCH { action: approve|reject|rate } — ผู้จัด
export const PATCH = handler(async (req, ctx: Ctx) => {
  const { id, vid } = await ctx.params;
  const { event, runner } = await loadOps(req, id, "plan");
  const body = await parseBody(req, actionSchema);
  const n = vidOf(vid);
  if (body.action === "approve") await approve(event, n, body.stationId, runner);
  else if (body.action === "reject") await reject(event, n, body.reason ?? null, runner);
  else await rateAndPay(event, n, body);
  return ok({ done: true });
});

// POST multipart "slip" — แนบสลิปโอนค่าตอบแทน (อาสาเปิดดูได้)
export const POST = handler(async (req, ctx: Ctx) => {
  rateLimit(req, "upload", LIMITS.upload.limit, LIMITS.upload.windowMs);
  const { id, vid } = await ctx.params;
  const { event } = await loadOps(req, id, "plan");
  const form = await req.formData().catch(() => null);
  const file = form?.get("slip");
  if (!(file instanceof File)) throw new ApiError(400, "bad_request", "ต้องแนบรูปในฟิลด์ slip");
  const rel = await saveImage(file, `ops/${event.id}`);
  await setPaySlip(event, vidOf(vid), rel);
  return ok({ done: true });
});
