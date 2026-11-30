import { ApiError, handler, ok } from "@/lib/api";
import { loadOps } from "@/lib/ops-api";
import { rateLimit } from "@/lib/rate-limit";
import { guideOf, refreshRouteRoads } from "@/services/ops-roads";
import { getDistanceRoute } from "@/services/routes";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string; distanceId: string }> };

// GET — คำบรรยายทางเลี้ยวของระยะนี้ · POST — ดึงชื่อถนนจาก OpenStreetMap ใหม่ (ผู้จัด)
export const GET = handler(async (req, ctx: Ctx) => {
  const { id, distanceId } = await ctx.params;
  const { event } = await loadOps(req, id, "view");
  const r = await getDistanceRoute(event.id, Number(distanceId));
  if (!r) throw new ApiError(404, "not_found", "ระยะนี้ยังไม่มีเส้นทาง");
  return ok({ guide: guideOf(r), roadsAt: r.roadWaysAt });
});

export const POST = handler(async (req, ctx: Ctx) => {
  rateLimit(req, "osm", 10, 10 * 60_000);
  const { id, distanceId } = await ctx.params;
  const { event } = await loadOps(req, id, "plan");
  const r = await refreshRouteRoads(event.id, Number(distanceId));
  return ok({ guide: guideOf(r), roadsAt: r.roadWaysAt });
});
