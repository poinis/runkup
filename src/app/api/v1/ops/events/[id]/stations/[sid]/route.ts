import { ApiError, handler, ok } from "@/lib/api";
import { loadOps } from "@/lib/ops-api";
import { stationPatchSchema } from "@/lib/ops-schemas";
import type { StationKind } from "@/lib/ops-stations";
import { parseBody } from "@/lib/validation";
import { opsDistances } from "@/services/ops";
import { deleteStation, toStationDto, updateStation } from "@/services/ops-stations";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string; sid: string }> };

export const PATCH = handler(async (req, ctx: Ctx) => {
  const { id, sid } = await ctx.params;
  const { event } = await loadOps(req, id, "plan");
  const b = await parseBody(req, stationPatchSchema);
  if (b.distanceId != null && !(await opsDistances(event.id)).some((d) => d.id === b.distanceId)) throw new ApiError(400, "bad_request", "ระยะนี้ไม่ใช่ของงานนี้");
  const s = await updateStation(event.id, Number(sid), { ...b, kind: b.kind as StationKind | undefined });
  return ok({ station: toStationDto(s) });
});

export const DELETE = handler(async (req, ctx: Ctx) => {
  const { id, sid } = await ctx.params;
  const { event } = await loadOps(req, id, "plan");
  await deleteStation(event.id, Number(sid));
  return ok({ deleted: true });
});
