import { z } from "zod";
import { ApiError, handler, ok } from "@/lib/api";
import { loadOps } from "@/lib/ops-api";
import { parseBody } from "@/lib/validation";
import { opsDistances } from "@/services/ops";
import { refreshRouteRoadsLater } from "@/services/ops-roads";
import { deleteDistanceRoute, getDistanceRoute, getRoute, parseGpx, parseKml, setDistanceRoute, toRouteDto, type LngLat } from "@/services/routes";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string; distanceId: string }> };

async function load(req: Request, ctx: Ctx, need: "view" | "plan") {
  const { id, distanceId } = await ctx.params;
  const { event } = await loadOps(req, id, need);
  const did = Number(distanceId);
  const d = (await opsDistances(event.id)).find((x) => x.id === did);
  if (!d) throw new ApiError(404, "not_found", "ไม่พบระยะนี้ในงาน");
  return { event, distance: d };
}

export const GET = handler(async (req, ctx: Ctx) => {
  const { event, distance } = await load(req, ctx, "view");
  const r = await getDistanceRoute(event.id, distance.id);
  return ok({ route: r ? toRouteDto(r) : null });
});

// PUT — JSON { coordinates } | { fromEvent: true } (คัดลอกเส้นทางทั้งงาน) | multipart file (.gpx / .kml)
export const PUT = handler(async (req, ctx: Ctx) => {
  const { event, distance } = await load(req, ctx, "plan");
  const ct = req.headers.get("content-type") ?? "";
  let input: { coords: LngLat[]; source: "draw" | "gpx" | "kml" | "event"; name?: string | null };
  if (ct.includes("multipart/form-data")) {
    const form = await req.formData().catch(() => null);
    const file = form?.get("file");
    if (!(file instanceof File)) throw new ApiError(400, "bad_request", "แนบไฟล์ GPX หรือ KML ในฟิลด์ file");
    if (file.size > 10_000_000) throw new ApiError(400, "bad_request", "ไฟล์ใหญ่เกิน 10 MB");
    const text = await file.text();
    const isKml = /\.kml$/i.test(file.name) || /<kml[\s>]/i.test(text.slice(0, 500));
    const parsed = isKml ? parseKml(text) : parseGpx(text);
    if (parsed.coords.length < 2) throw new ApiError(400, "bad_request", isKml ? "ไม่พบเส้นทาง (LineString) ในไฟล์ KML" : "ไม่พบจุดเส้นทางในไฟล์ GPX");
    input = { coords: parsed.coords, source: isKml ? "kml" : "gpx", name: parsed.name };
  } else {
    const body = await parseBody(
      req,
      z.union([z.object({ coordinates: z.array(z.tuple([z.number(), z.number()])).min(2).max(20_000) }), z.object({ fromEvent: z.literal(true) })]),
    );
    if ("fromEvent" in body) {
      const whole = await getRoute(event.id);
      if (!whole) throw new ApiError(404, "not_found", "งานนี้ยังไม่มีเส้นทางทั้งงานให้คัดลอก");
      input = { coords: whole.coordinates, source: "event", name: whole.name };
    } else input = { coords: body.coordinates as LngLat[], source: "draw" };
  }
  const r = await setDistanceRoute(event.id, distance.id, input);
  refreshRouteRoadsLater(event.id, distance.id);
  return ok({ route: toRouteDto(r) });
});

export const DELETE = handler(async (req, ctx: Ctx) => {
  const { event, distance } = await load(req, ctx, "plan");
  await deleteDistanceRoute(event.id, distance.id);
  return ok({ route: null });
});
