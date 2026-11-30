import { handler, ok } from "@/lib/api";
import { toActivityDto } from "@/services/activities";
import { requireRunner } from "@/services/sessions";
import { feedEntries, kudosFor } from "@/services/social";

export const dynamic = "force-dynamic";

// GET /api/v1/me/feed — การซ้อมของคนที่ติดตาม + ของฉัน พร้อมจำนวนปรบมือ
export const GET = handler(async (req) => {
  const me = await requireRunner(req);
  const url = new URL(req.url);
  const entries = await feedEntries(me.id, { limit: Number(url.searchParams.get("limit") ?? 30) });
  const social = await kudosFor(
    entries.flatMap((e) => (e.kind === "activity" ? [e.activity.id] : [])),
    me.id,
  );
  return ok({
    items: entries.map((e) =>
      e.kind === "activity"
        ? { kind: "activity", at: e.at, runner: e.runner, activity: { ...toActivityDto(e.activity), ...social.get(e.activity.id) } }
        : e.kind === "record"
          ? { kind: "record", at: e.at, runner: e.runner, record: e.record, eventSlug: e.eventSlug, bibNumber: e.bibNumber }
          : { kind: "meetup", at: e.at, runner: e.runner, event: e.event, participantCount: e.participantCount },
    ),
  });
});
