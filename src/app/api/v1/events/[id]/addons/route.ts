import { ApiError, handler, ok } from "@/lib/api";
import { addonsSchema } from "@/lib/event-schemas";
import { parseBody } from "@/lib/validation";
import { getEventByIdOrSlug, requireOrganizer } from "@/services/events";
import { listAddons, replaceAddons, toAddonDto } from "@/services/race";
import { requireRunner } from "@/services/sessions";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

export const GET = handler(async (_req, ctx: Ctx) => {
  const { id } = await ctx.params;
  const event = await getEventByIdOrSlug(id);
  if (!event) throw new ApiError(404, "not_found", "ไม่พบงาน");
  return ok({ addons: (await listAddons(event.id)).map(toAddonDto) });
});

export const PUT = handler(async (req, ctx: Ctx) => {
  const { id } = await ctx.params;
  const runner = await requireRunner(req);
  const event = await getEventByIdOrSlug(id);
  if (!event) throw new ApiError(404, "not_found", "ไม่พบงาน");
  await requireOrganizer(event, runner);
  const { addons } = await parseBody(req, addonsSchema);
  return ok({ addons: (await replaceAddons(event, addons)).map(toAddonDto) });
});
