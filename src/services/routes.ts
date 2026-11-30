import { and, eq, isNull } from "drizzle-orm";
import { db, schema } from "@/db";
import { ApiError } from "@/lib/api";
import type { EventRow } from "./events";
import { distanceMeters } from "./records";

const { routes, events } = schema;

export type RouteRow = typeof routes.$inferSelect;
export type LngLat = [number, number];

export const toRouteDto = (r: RouteRow) => ({
  coordinates: r.coordinates,
  distanceM: r.distanceM,
  laps: r.laps,
  totalM: r.distanceM * r.laps,
  source: r.source,
  name: r.name,
  updatedAt: r.updatedAt,
});

export function lineDistanceM(coords: LngLat[]): number {
  let d = 0;
  for (let i = 1; i < coords.length; i++) d += distanceMeters(coords[i - 1][1], coords[i - 1][0], coords[i][1], coords[i][0]);
  return Math.round(d);
}

// GPX → พิกัด (trkpt หรือ rtept) — parser แบบ regex พอสำหรับไฟล์จากนาฬิกา/Strava
export function parseGpx(xml: string): { coords: LngLat[]; name: string | null } {
  const coords: LngLat[] = [];
  const re = /<(?:trkpt|rtept)\b[^>]*\blat="(-?[\d.]+)"[^>]*\blon="(-?[\d.]+)"|<(?:trkpt|rtept)\b[^>]*\blon="(-?[\d.]+)"[^>]*\blat="(-?[\d.]+)"/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(xml))) {
    const lat = Number(m[1] ?? m[4]);
    const lon = Number(m[2] ?? m[3]);
    if (Number.isFinite(lat) && Number.isFinite(lon)) coords.push([lon, lat]);
  }
  const name = /<name>([^<]{1,120})<\/name>/.exec(xml)?.[1]?.trim() ?? null;
  return { coords, name };
}

// ลดจำนวนจุดถ้ามากเกิน (เก็บทุก n จุด) ให้เส้นยังใกล้เคียง
function thin(coords: LngLat[], max = 2000): LngLat[] {
  if (coords.length <= max) return coords;
  const step = Math.ceil(coords.length / max);
  const out = coords.filter((_, i) => i % step === 0);
  if (out[out.length - 1] !== coords[coords.length - 1]) out.push(coords[coords.length - 1]);
  return out;
}

export async function getRoute(eventId: number): Promise<RouteRow | undefined> {
  const rows = await db.select().from(routes).where(and(eq(routes.eventId, eventId), isNull(routes.distanceId))).limit(1);
  return rows[0];
}

// ตั้ง Route (แทนที่ของเดิม) และอัปเดตระยะงานให้ = ระยะต่อรอบ × รอบ
export async function setRoute(event: EventRow, input: { coords: LngLat[]; laps: number; source: "draw" | "gpx"; name?: string | null }): Promise<RouteRow> {
  const coords = thin(input.coords.filter((c) => Array.isArray(c) && c.length === 2 && Math.abs(c[0]) <= 180 && Math.abs(c[1]) <= 90));
  if (coords.length < 2) throw new ApiError(400, "bad_request", "เส้นทางต้องมีอย่างน้อย 2 จุด");
  if (!Number.isInteger(input.laps) || input.laps < 1 || input.laps > 500) throw new ApiError(400, "bad_request", "จำนวนรอบต้องเป็น 1–500");
  const distanceM = lineDistanceM(coords);
  if (distanceM < 10) throw new ApiError(400, "bad_request", "เส้นทางสั้นเกินไป");
  return db.transaction(async (tx) => {
    await tx.delete(routes).where(and(eq(routes.eventId, event.id), isNull(routes.distanceId)));
    const [row] = await tx
      .insert(routes)
      .values({ eventId: event.id, coordinates: coords, distanceM, laps: input.laps, source: input.source, name: input.name ?? null })
      .returning();
    await tx.update(events).set({ distanceM: distanceM * input.laps, updatedAt: new Date() }).where(eq(events.id, event.id));
    return row;
  });
}

export async function deleteRoute(event: EventRow): Promise<void> {
  await db.delete(routes).where(and(eq(routes.eventId, event.id), isNull(routes.distanceId)));
}

// ---------- Route ต่อ Distance (Ops Room) ----------
export function cleanCoords(input: LngLat[]): LngLat[] {
  return thin(input.filter((c) => Array.isArray(c) && c.length >= 2 && Number.isFinite(c[0]) && Number.isFinite(c[1]) && Math.abs(c[0]) <= 180 && Math.abs(c[1]) <= 90).map((c) => [c[0], c[1]] as LngLat), 4000);
}

export async function getDistanceRoute(eventId: number, distanceId: number): Promise<RouteRow | undefined> {
  const rows = await db.select().from(routes).where(and(eq(routes.eventId, eventId), eq(routes.distanceId, distanceId))).limit(1);
  return rows[0];
}

export async function listDistanceRoutes(eventId: number): Promise<RouteRow[]> {
  const rows = await db.select().from(routes).where(eq(routes.eventId, eventId));
  return rows.filter((r) => r.distanceId !== null);
}

export async function setDistanceRoute(eventId: number, distanceId: number, input: { coords: LngLat[]; source: "draw" | "gpx" | "kml" | "event"; name?: string | null }): Promise<RouteRow> {
  const coords = cleanCoords(input.coords);
  if (coords.length < 2) throw new ApiError(400, "bad_request", "เส้นทางต้องมีอย่างน้อย 2 จุด");
  const distanceM = lineDistanceM(coords);
  if (distanceM < 10) throw new ApiError(400, "bad_request", "เส้นทางสั้นเกินไป");
  return db.transaction(async (tx) => {
    await tx.delete(routes).where(and(eq(routes.eventId, eventId), eq(routes.distanceId, distanceId)));
    const [row] = await tx.insert(routes).values({ eventId, distanceId, coordinates: coords, distanceM, laps: 1, source: input.source, name: input.name ?? null }).returning();
    return row;
  });
}

export async function deleteDistanceRoute(eventId: number, distanceId: number): Promise<void> {
  await db.delete(routes).where(and(eq(routes.eventId, eventId), eq(routes.distanceId, distanceId)));
}

// KML (Google My Maps/Earth) → พิกัดจาก <LineString><coordinates>lng,lat[,alt] ...
export function parseKml(xml: string): { coords: LngLat[]; name: string | null } {
  const coords: LngLat[] = [];
  const re = /<LineString\b[\s\S]*?<coordinates>([\s\S]*?)<\/coordinates>/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(xml))) {
    for (const tok of m[1].trim().split(/\s+/)) {
      const [lng, lat] = tok.split(",").map(Number);
      if (Number.isFinite(lng) && Number.isFinite(lat)) coords.push([lng, lat]);
    }
  }
  const name = /<name>([^<]{1,120})<\/name>/.exec(xml)?.[1]?.trim() ?? null;
  return { coords, name };
}
