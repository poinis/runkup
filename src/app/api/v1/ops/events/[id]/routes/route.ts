import { handler, ok } from "@/lib/api";
import { loadOps } from "@/lib/ops-api";
import { opsDistances } from "@/services/ops";
import { getRoute, listDistanceRoutes, toRouteDto } from "@/services/routes";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

// GET /api/v1/ops/events/:id/routes — ทุกระยะพร้อมเส้นทาง (ถ้ามี) + เส้นทางทั้งงาน (ไว้ดึงมาเป็นจุดเริ่ม)
export const GET = handler(async (req, ctx: Ctx) => {
  const { id } = await ctx.params;
  const { event } = await loadOps(req, id, "view");
  const [ds, rs, whole] = await Promise.all([opsDistances(event.id), listDistanceRoutes(event.id), getRoute(event.id)]);
  return ok({
    distances: ds.map((d) => {
      const r = rs.find((x) => x.distanceId === d.id);
      return { ...d, route: r ? toRouteDto(r) : null };
    }),
    eventRoute: whole ? toRouteDto(whole) : null,
  });
});
