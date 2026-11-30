import { z } from "zod";
import { ApiError, handler, ok } from "@/lib/api";
import { LIMITS, rateLimit } from "@/lib/rate-limit";
import { saveImage } from "@/lib/uploads";
import { parseBody } from "@/lib/validation";
import { loadTeamEvent } from "@/services/ops-teams";
import { approve, rateAndPay, reject, setPaySlip } from "@/services/ops-volunteer";
import { requireRunner } from "@/services/sessions";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ teamId: string; eventId: string; vid: string }> };
const vidOf = (s: string) => {
  const n = Number(s);
  if (!Number.isInteger(n) || n <= 0) throw new ApiError(404, "not_found", "ไม่พบใบสมัคร");
  return n;
};
const actionSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("approve"), stationId: z.number().int() }),
  z.object({ action: z.literal("reject"), reason: z.string().max(200).nullable().optional() }),
  z.object({ action: z.literal("rate"), score: z.number().int().min(1).max(5).nullable().optional(), scoreNote: z.string().max(300).nullable().optional(), payAmount: z.number().int().min(0).max(100_000).nullable().optional(), paid: z.boolean().optional() }),
]);

// PATCH — ทีมยืนยัน/ไม่รับ/ให้คะแนน/ค่าตอบแทน เฉพาะใบสมัครของทีม
export const PATCH = handler(async (req, ctx: Ctx) => {
  const { teamId, eventId, vid } = await ctx.params;
  const runner = await requireRunner(req);
  const { team, event } = await loadTeamEvent(Number(teamId), Number(eventId), runner);
  const body = await parseBody(req, actionSchema);
  const n = vidOf(vid);
  if (body.action === "approve") await approve(event, n, body.stationId, runner, team.id);
  else if (body.action === "reject") await reject(event, n, body.reason ?? null, runner, team.id);
  else await rateAndPay(event, n, body, team.id);
  return ok({ done: true });
});

// POST multipart "slip" — สลิปค่าตอบแทนของทีม (เก็บแยกจากไฟล์ของผู้จัด)
export const POST = handler(async (req, ctx: Ctx) => {
  rateLimit(req, "upload", LIMITS.upload.limit, LIMITS.upload.windowMs);
  const { teamId, eventId, vid } = await ctx.params;
  const { team, event } = await loadTeamEvent(Number(teamId), Number(eventId), await requireRunner(req));
  const form = await req.formData().catch(() => null);
  const file = form?.get("slip");
  if (!(file instanceof File)) throw new ApiError(400, "bad_request", "ต้องแนบรูปในฟิลด์ slip");
  const rel = await saveImage(file, `opsteam/${team.id}`);
  await setPaySlip(event, vidOf(vid), rel, team.id);
  return ok({ done: true });
});
