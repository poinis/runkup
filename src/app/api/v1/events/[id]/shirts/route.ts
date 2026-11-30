import { z } from "zod";
import { ApiError, handler, ok } from "@/lib/api";
import { parseBody } from "@/lib/validation";
import { getEventByIdOrSlug, requireOrganizer } from "@/services/events";
import { setShirts, shirtsSummary } from "@/services/shirts";
import { requireRunner } from "@/services/sessions";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

const bodySchema = z.object({
  mode: z.enum(["none", "limited", "cutoff"]),
  cutoffAt: z.coerce.date().nullable().optional(),
  sizes: z.array(z.object({ label: z.string().trim().min(1).max(10), stock: z.number().int().min(0).max(100_000).nullable() })).max(20).default([]),
});

// GET — สาธารณะ: โหมด/ไซซ์/ที่เหลือ (ไม่รวมยอดแยกสถานะ)
export const GET = handler(async (_req, ctx: Ctx) => {
  const { id } = await ctx.params;
  const event = await getEventByIdOrSlug(id);
  if (!event) throw new ApiError(404, "not_found", "ไม่พบงาน");
  const s = await shirtsSummary(event);
  return ok({ shirts: { mode: s.mode, cutoffAt: s.cutoffAt, afterCutoff: s.afterCutoff, sizes: s.sizes } });
});

// PUT — organizer ตั้งค่าเสื้อ
export const PUT = handler(async (req, ctx: Ctx) => {
  const { id } = await ctx.params;
  const runner = await requireRunner(req);
  const event = await getEventByIdOrSlug(id);
  if (!event) throw new ApiError(404, "not_found", "ไม่พบงาน");
  await requireOrganizer(event, runner);
  const body = await parseBody(req, bodySchema);
  await setShirts(event, body);
  const fresh = (await getEventByIdOrSlug(String(event.id)))!;
  return ok({ shirts: await shirtsSummary(fresh) });
});
