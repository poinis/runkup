import { ApiError, handler, ok } from "@/lib/api";
import { createEventSchema, listEventsQuerySchema } from "@/lib/event-schemas";
import { parseBody } from "@/lib/validation";
import { createEvent, getOrganizer, listPublicEvents, toEventDto } from "@/services/events";
import { requireRunner } from "@/services/sessions";

export const dynamic = "force-dynamic";

export const GET = handler(async (req) => {
  const url = new URL(req.url);
  const parsed = listEventsQuerySchema.safeParse(Object.fromEntries(url.searchParams));
  if (!parsed.success) throw new ApiError(400, "bad_request", parsed.error.issues[0].message);
  const q = parsed.data;
  // to=YYYY-MM-DD หมายถึงรวมทั้งวันนั้น
  const to = q.to ? new Date(q.to.getTime() + 86_400_000) : undefined;
  return ok({ events: await listPublicEvents({ ...q, to }) });
});

export const POST = handler(async (req) => {
  const runner = await requireRunner(req);
  const { virtual, ...body } = await parseBody(req, createEventSchema);
  if (body.type === "virtual" && !virtual) throw new ApiError(400, "bad_request", "Virtual Run ต้องระบุเป้าหมายระยะ");
  if (body.type === "virtual" && !body.endsAt) throw new ApiError(400, "bad_request", "Virtual Run ต้องระบุวันสิ้นสุดช่วงส่งหลักฐาน");
  const event = await createEvent(runner, { ...body, virtualTargetM: virtual?.targetDistanceM ?? null, virtualCumulative: virtual?.cumulative ?? false });
  return ok({ event: toEventDto(event, await getOrganizer(event.id)) }, { status: 201 });
});
