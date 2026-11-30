import { and, asc, eq, ne } from "drizzle-orm";
import { db, schema } from "@/db";
import { ApiError } from "@/lib/api";
import { lineKm, projectOnLine, segKm, type LngLat } from "@/lib/ops-geo";
import { KIND_KEYS, OFF_ROUTE_M, STATION_KINDS, type StationKind } from "@/lib/ops-stations";
import { getDistanceRoute } from "./routes";

const { opsStations } = schema;
export type StationRow = typeof opsStations.$inferSelect;

export const toStationDto = (s: StationRow) => ({
  id: s.id,
  kind: s.kind,
  team: s.team,
  code: s.code,
  name: s.name,
  lng: s.lng,
  lat: s.lat,
  kmMark: s.kmMark,
  distanceId: s.distanceId,
  radiusM: s.radiusM,
  shiftStart: s.shiftStart,
  shiftEnd: s.shiftEnd,
  needCount: s.needCount,
  sector: s.sector,
  note: s.note,
  openVolunteer: s.openVolunteer,
});
export type StationDto = ReturnType<typeof toStationDto>;

export async function listStations(eventId: number): Promise<StationRow[]> {
  return db.select().from(opsStations).where(eq(opsStations.eventId, eventId)).orderBy(asc(opsStations.sort), asc(opsStations.id));
}

async function getStation(eventId: number, id: number): Promise<StationRow> {
  const [s] = await db.select().from(opsStations).where(and(eq(opsStations.eventId, eventId), eq(opsStations.id, id))).limit(1);
  if (!s) throw new ApiError(404, "not_found", "ไม่พบจุดนี้");
  return s;
}

// รหัสถัดไปของประเภท (W1, W2 …) — ประเภทที่ไม่มี prefix (ตำรวจ) = ว่าง ให้กรอกเอง
export async function nextCode(eventId: number, kind: StationKind): Promise<string | null> {
  const pre = STATION_KINDS[kind].prefix;
  if (!pre) return null;
  const used = new Set((await listStations(eventId)).map((s) => s.code));
  for (let i = 1; i < 1000; i++) if (!used.has(`${pre}${i}`)) return `${pre}${i}`;
  return null;
}

// ตำแหน่งตามเส้นทางของระยะ (กม. ทศนิยม 2) — ห่างเส้นเกิน 150 ม. = null
export async function kmMarkFor(eventId: number, distanceId: number | null, at: LngLat): Promise<number | null> {
  if (!distanceId) return null;
  const r = await getDistanceRoute(eventId, distanceId);
  if (!r) return null;
  const p = projectOnLine(at, r.coordinates as LngLat[]);
  return p && p.offM <= OFF_ROUTE_M ? Math.round(p.km * 100) / 100 : null;
}

async function ensureCodeFree(eventId: number, code: string | null, exceptId?: number) {
  if (!code) return;
  const where = exceptId ? and(eq(opsStations.eventId, eventId), eq(opsStations.code, code), ne(opsStations.id, exceptId)) : and(eq(opsStations.eventId, eventId), eq(opsStations.code, code));
  const [dup] = await db.select({ id: opsStations.id }).from(opsStations).where(where).limit(1);
  if (dup) throw new ApiError(409, "code_taken", `รหัส ${code} ใช้แล้วในงานนี้`);
}

export type StationInput = {
  kind: StationKind;
  team?: string;
  code?: string | null;
  name?: string;
  lng: number;
  lat: number;
  distanceId?: number | null;
  kmMark?: number | null;
  radiusM?: number | null;
  shiftStart?: string | null;
  shiftEnd?: string | null;
  needCount?: number;
  sector?: string | null;
  note?: string | null;
  openVolunteer?: boolean;
};

export async function createStation(eventId: number, input: StationInput): Promise<StationRow> {
  if (!KIND_KEYS.includes(input.kind)) throw new ApiError(400, "bad_request", "ประเภทจุดไม่ถูกต้อง");
  const k = STATION_KINDS[input.kind];
  const code = input.code === undefined ? await nextCode(eventId, input.kind) : input.code?.trim() || null;
  await ensureCodeFree(eventId, code);
  const kmMark = input.kmMark !== undefined ? input.kmMark : await kmMarkFor(eventId, input.distanceId ?? null, [input.lng, input.lat]);
  const count = (await listStations(eventId)).length;
  const [row] = await db
    .insert(opsStations)
    .values({
      eventId,
      kind: input.kind,
      team: input.team ?? k.team,
      code,
      name: input.name?.trim() || `${k.label}${kmMark != null ? ` กม. ${kmMark}` : ""}`,
      lng: input.lng,
      lat: input.lat,
      kmMark,
      distanceId: input.distanceId ?? null,
      radiusM: input.radiusM ?? null,
      shiftStart: input.shiftStart ?? null,
      shiftEnd: input.shiftEnd ?? null,
      needCount: input.needCount ?? (input.kind === "water" ? 3 : 1),
      sector: input.sector ?? null,
      note: input.note ?? null,
      openVolunteer: input.openVolunteer ?? input.kind === "water",
      sort: count,
    })
    .returning();
  return row;
}

export async function updateStation(eventId: number, id: number, patch: Partial<StationInput>): Promise<StationRow> {
  const cur = await getStation(eventId, id);
  if (patch.kind && !KIND_KEYS.includes(patch.kind)) throw new ApiError(400, "bad_request", "ประเภทจุดไม่ถูกต้อง");
  const code = patch.code === undefined ? cur.code : patch.code?.trim() || null;
  await ensureCodeFree(eventId, code, id);
  const moved = (patch.lng !== undefined && patch.lng !== cur.lng) || (patch.lat !== undefined && patch.lat !== cur.lat) || (patch.distanceId !== undefined && patch.distanceId !== cur.distanceId);
  const lng = patch.lng ?? cur.lng;
  const lat = patch.lat ?? cur.lat;
  const distanceId = patch.distanceId === undefined ? cur.distanceId : patch.distanceId;
  // ย้ายจุด/เปลี่ยนระยะ → คำนวณ km ใหม่ (ถ้าไม่ได้ส่งค่า km มาเอง)
  const kmMark = patch.kmMark !== undefined ? patch.kmMark : moved ? ((await kmMarkFor(eventId, distanceId, [lng, lat])) ?? cur.kmMark) : cur.kmMark;
  const [row] = await db
    .update(opsStations)
    .set({
      kind: patch.kind ?? cur.kind,
      team: patch.team ?? cur.team,
      code,
      name: patch.name?.trim() || cur.name,
      lng,
      lat,
      kmMark,
      distanceId,
      radiusM: patch.radiusM === undefined ? cur.radiusM : patch.radiusM,
      shiftStart: patch.shiftStart === undefined ? cur.shiftStart : patch.shiftStart,
      shiftEnd: patch.shiftEnd === undefined ? cur.shiftEnd : patch.shiftEnd,
      needCount: patch.needCount ?? cur.needCount,
      sector: patch.sector === undefined ? cur.sector : patch.sector,
      note: patch.note === undefined ? cur.note : patch.note,
      openVolunteer: patch.openVolunteer ?? cur.openVolunteer,
      updatedAt: new Date(),
    })
    .where(eq(opsStations.id, id))
    .returning();
  return row;
}

export async function deleteStation(eventId: number, id: number): Promise<void> {
  await getStation(eventId, id);
  await db.delete(opsStations).where(eq(opsStations.id, id));
}

// จุดน้ำทุก stepKm ตามเส้นทางของระยะ (ไม่รวมช่วง 300 ม. สุดท้าย) ข้ามถ้ามีจุดน้ำเดิมใกล้กว่า 150 ม.
export async function generateWaterStations(eventId: number, distanceId: number, stepKm: number): Promise<{ created: StationRow[]; skipped: number }> {
  if (!(stepKm >= 0.5 && stepKm <= 20)) throw new ApiError(400, "bad_request", "ระยะห่างจุดน้ำต้องอยู่ระหว่าง 0.5–20 กม.");
  const r = await getDistanceRoute(eventId, distanceId);
  if (!r) throw new ApiError(400, "no_route", "วาดเส้นทางของระยะนี้ก่อน");
  const c = r.coordinates as LngLat[];
  const total = lineKm(c);
  const existing = (await listStations(eventId)).filter((s) => s.kind === "water").map((s) => [s.lng, s.lat] as LngLat);
  const created: StationRow[] = [];
  let skipped = 0;
  let acc = 0;
  let next = stepKm;
  for (let i = 1; i < c.length && next < total - 0.3; i++) {
    const seg = segKm(c[i - 1], c[i]);
    while (seg > 0 && acc + seg >= next && next < total - 0.3) {
      const t = (next - acc) / seg;
      const at: LngLat = [Math.round((c[i - 1][0] + (c[i][0] - c[i - 1][0]) * t) * 1e6) / 1e6, Math.round((c[i - 1][1] + (c[i][1] - c[i - 1][1]) * t) * 1e6) / 1e6];
      if (existing.some((p) => segKm(p, at) < OFF_ROUTE_M / 1000)) skipped++;
      else {
        const km = Math.round(next * 100) / 100;
        const s = await createStation(eventId, { kind: "water", lng: at[0], lat: at[1], distanceId, kmMark: km, name: `จุดน้ำ กม. ${km}`, needCount: 3 });
        created.push(s);
        existing.push(at);
      }
      next += stepKm;
    }
    acc += seg;
  }
  return { created, skipped };
}
