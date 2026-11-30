import { z } from "zod";
import { ApiError, handler, ok } from "@/lib/api";
import { canView, getEventByIdOrSlug, requireOrganizer, roleOf } from "@/services/events";
import { deleteRoute, getRoute, parseGpx, setRoute, toRouteDto, type LngLat } from "@/services/routes";
import { requireRunner, runnerFromToken, tokenFromRequest } from "@/services/sessions";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

export const GET = handler(async (req, ctx: Ctx) => {
  const { id } = await ctx.params;
  const event = await getEventByIdOrSlug(id);
  const viewer = await runnerFromToken(await tokenFromRequest(req));
  const role = event ? await roleOf(event.id, viewer?.id) : null;
  if (!event || !canView(event, role)) throw new ApiError(404, "not_found", "ไม่พบงาน");
  const r = await getRoute(event.id);
  return ok({ route: r ? toRouteDto(r) : null });
});

const drawSchema = z.object({
  coordinates: z.array(z.tuple([z.number(), z.number()])).min(2).max(20_000),
  laps: z.number().int().min(1).max(500),
  name: z.string().trim().max(120).nullable().optional(),
});

// PUT — JSON { coordinates: [lng,lat][], laps } หรือ multipart { gpx: File, laps }
export const PUT = handler(async (req, ctx: Ctx) => {
  const { id } = await ctx.params;
  const runner = await requireRunner(req);
  const event = await getEventByIdOrSlug(id);
  if (!event) throw new ApiError(404, "not_found", "ไม่พบงาน");
  await requireOrganizer(event, runner);

  const ctype = req.headers.get("content-type") ?? "";
  if (ctype.includes("multipart/form-data")) {
    const form = await req.formData();
    const file = form.get("gpx");
    if (!(file instanceof File)) throw new ApiError(400, "bad_request", "ต้องแนบไฟล์ GPX ในฟิลด์ gpx");
    if (file.size > 10 * 1024 * 1024) throw new ApiError(400, "file_too_large", "ไฟล์ใหญ่เกิน 10 MB");
    const laps = Number(form.get("laps") ?? 1);
    const { coords, name } = parseGpx(await file.text());
    if (coords.length < 2) throw new ApiError(400, "bad_request", "อ่านพิกัดจาก GPX ไม่ได้");
    const row = await setRoute(event, { coords, laps, source: "gpx", name });
    return ok({ route: toRouteDto(row) });
  }
  const body = (await req.json().catch(() => null)) as unknown;
  const parsed = drawSchema.safeParse(body);
  if (!parsed.success) throw new ApiError(400, "bad_request", parsed.error.issues[0].message);
  const row = await setRoute(event, { coords: parsed.data.coordinates as LngLat[], laps: parsed.data.laps, source: "draw", name: parsed.data.name ?? null });
  return ok({ route: toRouteDto(row) });
});

export const DELETE = handler(async (req, ctx: Ctx) => {
  const { id } = await ctx.params;
  const runner = await requireRunner(req);
  const event = await getEventByIdOrSlug(id);
  if (!event) throw new ApiError(404, "not_found", "ไม่พบงาน");
  await requireOrganizer(event, runner);
  await deleteRoute(event);
  return ok({ route: null });
});
