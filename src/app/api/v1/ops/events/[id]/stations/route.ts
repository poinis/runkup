import { ApiError, handler, ok } from "@/lib/api";
import { loadOps } from "@/lib/ops-api";
import { stationCreateSchema } from "@/lib/ops-schemas";
import type { StationKind } from "@/lib/ops-stations";
import { parseBody } from "@/lib/validation";
import { opsDistances } from "@/services/ops";
import { createStation, listStations, toStationDto } from "@/services/ops-stations";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

export const GET = handler(async (req, ctx: Ctx) => {
  const { id } = await ctx.params;
  const { event } = await loadOps(req, id, "view");
  return ok({ stations: (await listStations(event.id)).map(toStationDto) });
});

// POST — ปักจุดใหม่ (รหัส/ชื่อ/ฝ่าย/km ตั้งให้อัตโนมัติถ้าไม่ส่ง)
export const POST = handler(async (req, ctx: Ctx) => {
  const { id } = await ctx.params;
  const { event } = await loadOps(req, id, "plan");
  const b = await parseBody(req, stationCreateSchema);
  if (b.distanceId != null && !(await opsDistances(event.id)).some((d) => d.id === b.distanceId)) throw new ApiError(400, "bad_request", "ระยะนี้ไม่ใช่ของงานนี้");
  const s = await createStation(event.id, { ...b, kind: b.kind as StationKind });
  return ok({ station: toStationDto(s) }, { status: 201 });
});
