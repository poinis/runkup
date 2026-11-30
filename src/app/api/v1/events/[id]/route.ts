import { ApiError, handler, ok } from "@/lib/api";
import { updateEventSchema } from "@/lib/event-schemas";
import { parseBody } from "@/lib/validation";
import { canView, getEventByIdOrSlug, getOrganizer, isRegistrationOpen, requireOrganizer, roleOf, toEventDto, updateEvent } from "@/services/events";
import { activeRegistration, countParticipants, toRegistrationDto } from "@/services/registrations";
import { listAddons, listDistances, toAddonDto, toDistanceDto } from "@/services/race";
import { requireRunner, runnerFromToken, tokenFromRequest } from "@/services/sessions";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

export const GET = handler(async (req, ctx: Ctx) => {
  const { id } = await ctx.params;
  const event = await getEventByIdOrSlug(id);
  const viewer = await runnerFromToken(await tokenFromRequest(req));
  const role = event ? await roleOf(event.id, viewer?.id) : null;
  if (!event || !canView(event, role ?? (viewer?.isAdmin ? "admin" : null))) throw new ApiError(404, "not_found", "ไม่พบงาน");
  const [organizer, participantCount, mine] = await Promise.all([
    getOrganizer(event.id),
    countParticipants(event.id),
    viewer ? activeRegistration(event.id, viewer.id) : undefined,
  ]);
  const [ds, as] = event.type === "race" ? await Promise.all([listDistances(event.id), listAddons(event.id)]) : [[], []];
  return ok({
    event: { ...toEventDto(event, organizer), distances: ds.map(toDistanceDto), addons: as.map(toAddonDto) },
    viewerRole: role,
    participantCount,
    myRegistration: mine ? toRegistrationDto(mine) : null,
    registrationOpen: isRegistrationOpen(event),
  });
});

export const PATCH = handler(async (req, ctx: Ctx) => {
  const { id } = await ctx.params;
  const runner = await requireRunner(req);
  const event = await getEventByIdOrSlug(id);
  if (!event) throw new ApiError(404, "not_found", "ไม่พบงาน");
  await requireOrganizer(event, runner);
  if (["cancelled", "suspended"].includes(event.status)) throw new ApiError(409, "invalid_status", "งานนี้แก้ไขไม่ได้แล้ว");
  const { organizerDetails, virtual, ...rest } = await parseBody(req, updateEventSchema);
  const patch = { ...rest, ...(organizerDetails ?? {}), ...(virtual ? { virtualTargetM: virtual.targetDistanceM, virtualCumulative: virtual.cumulative } : {}) };
  const opens = patch.registrationOpensAt ?? event.registrationOpensAt;
  const closes = patch.registrationClosesAt ?? event.registrationClosesAt;
  if (opens >= closes) throw new ApiError(400, "bad_request", "วันปิดรับต้องหลังวันเปิดรับ");
  const updated = await updateEvent(event.id, patch);
  return ok({ event: toEventDto(updated, await getOrganizer(event.id)) });
});
