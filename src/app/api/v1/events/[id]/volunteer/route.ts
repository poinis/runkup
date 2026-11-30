import { z } from "zod";
import { ApiError, handler, ok } from "@/lib/api";
import { rateLimit } from "@/lib/rate-limit";
import { parseBody } from "@/lib/validation";
import { getEventByIdOrSlug } from "@/services/events";
import { acceptingVolunteers, apply, myApplication, openPositions } from "@/services/ops-volunteer";
import { requireRunner, runnerFromToken, tokenFromRequest } from "@/services/sessions";
import { eventTeams } from "@/services/ops-teams";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

async function load(id: string) {
  const e = await getEventByIdOrSlug(id);
  if (!e || !e.opsEnabledAt || !e.opsVolunteerOpen || e.status !== "published") throw new ApiError(404, "not_found", "งานนี้ไม่ได้เปิดรับอาสาสมัคร");
  return e;
}

// GET — ตำแหน่งที่เปิดรับอาสา + ใบสมัครของฉัน (ถ้าล็อกอิน)
export const GET = handler(async (req, ctx: Ctx) => {
  const e = await load((await ctx.params).id);
  const viewer = await runnerFromToken(await tokenFromRequest(req));
  return ok({
    accepting: acceptingVolunteers(e),
    info: e.opsVolunteerInfo,
    pay: e.opsVolunteerPay,
    cancelHours: e.opsVolunteerCancelHours,
    auto: e.opsVolunteerAuto,
    positions: await openPositions(e.id),
    teams: (await eventTeams(e.id)).map((t) => ({ id: t.id, name: t.name, about: t.about })),
    mine: viewer ? await myApplication(e.id, viewer.id) : null,
  });
});

// POST { prefs: [stationId ×1–3], note? } — สมัครเป็นอาสา
export const POST = handler(async (req, ctx: Ctx) => {
  rateLimit(req, "volunteer", 10, 10 * 60_000);
  const runner = await requireRunner(req);
  const e = await load((await ctx.params).id);
  const body = await parseBody(req, z.object({ prefs: z.array(z.number().int()).min(1).max(3), note: z.string().max(300).nullable().optional(), teamId: z.number().int().nullable().optional() }));
  const r = await apply(e, runner, body);
  return ok({ status: r.volunteer.status, id: r.volunteer.id, firstTime: r.firstTime, station: r.station ? { id: r.station.id, code: r.station.code, name: r.station.name } : null }, { status: 201 });
});
