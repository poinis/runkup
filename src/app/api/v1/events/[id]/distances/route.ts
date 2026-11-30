import { ApiError, handler, ok } from "@/lib/api";
import { distancesSchema } from "@/lib/event-schemas";
import { parseBody } from "@/lib/validation";
import { getEventByIdOrSlug, requireOrganizer } from "@/services/events";
import { listDistances, replaceDistances, toDistanceDto } from "@/services/race";
import { requireRunner } from "@/services/sessions";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

export const GET = handler(async (_req, ctx: Ctx) => {
  const { id } = await ctx.params;
  const event = await getEventByIdOrSlug(id);
  if (!event) throw new ApiError(404, "not_found", "ไม่พบงาน");
  return ok({ distances: (await listDistances(event.id)).map(toDistanceDto) });
});

// PUT — แทนที่ชุดระยะทั้งหมด (organizer)
export const PUT = handler(async (req, ctx: Ctx) => {
  const { id } = await ctx.params;
  const runner = await requireRunner(req);
  const event = await getEventByIdOrSlug(id);
  if (!event) throw new ApiError(404, "not_found", "ไม่พบงาน");
  await requireOrganizer(event, runner);
  if (event.type !== "race") throw new ApiError(400, "bad_request", "ตั้งระยะได้เฉพาะ Race");
  const { distances } = await parseBody(req, distancesSchema);
  return ok({ distances: (await replaceDistances(event, distances)).map(toDistanceDto) });
});
