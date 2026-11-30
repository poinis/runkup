import { ApiError, handler, ok } from "@/lib/api";
import { loadOps } from "@/lib/ops-api";
import { waterSchema } from "@/lib/ops-schemas";
import { parseBody } from "@/lib/validation";
import { opsDistances } from "@/services/ops";
import { generateWaterStations, toStationDto } from "@/services/ops-stations";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

// POST { distanceId, stepKm } — สร้างจุดน้ำทุก X กม. ตามเส้นทางของระยะ
export const POST = handler(async (req, ctx: Ctx) => {
  const { id } = await ctx.params;
  const { event } = await loadOps(req, id, "plan");
  const b = await parseBody(req, waterSchema);
  if (!(await opsDistances(event.id)).some((d) => d.id === b.distanceId)) throw new ApiError(400, "bad_request", "ระยะนี้ไม่ใช่ของงานนี้");
  const r = await generateWaterStations(event.id, b.distanceId, b.stepKm);
  return ok({ created: r.created.map(toStationDto), skipped: r.skipped }, { status: 201 });
});
