import { and, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { ApiError } from "@/lib/api";
import type { LngLat } from "@/lib/ops-geo";
import { analyzeRoute, samplePath, waysFromOverpass, type RoadWay, type RouteGuide } from "@/lib/ops-turns";
import type { RouteRow } from "./routes";
import { roadWaysFromTiles } from "./osm-tiles";

const { routes } = schema;
// เซิร์ฟเวอร์ Overpass สาธารณะมักเต็ม → ลองทีละตัวจนกว่าจะได้
const OVERPASS = () =>
  process.env.OVERPASS_URL ? process.env.OVERPASS_URL.split(",") : ["https://overpass-api.de/api/interpreter", "https://overpass.kumi.systems/api/interpreter", "https://overpass.private.coffee/api/interpreter"];

// ดึงชื่อถนนจาก OpenStreetMap ตามแนวเส้นทาง — ส่งออกไปแค่พิกัดเส้นทาง/เลขไทล์
export async function fetchRoadWays(coords: LngLat[]): Promise<RoadWay[]> {
  if (process.env.OSM_MOCK === "1") return mockWays(coords);
  // ทางหลัก: ไทล์แผนที่ OpenFreeMap (เร็ว ไม่มีคิว) · สำรอง: Overpass
  try {
    const ways = await roadWaysFromTiles(coords);
    if (ways.length) return ways;
  } catch (e) {
    console.error("[ops-roads] tiles", e instanceof Error ? e.message : e);
  }
  const pts = samplePath(coords, 0.1, 500);
  const line = pts.map(([lng, lat]) => `${lat.toFixed(6)},${lng.toFixed(6)}`).join(",");
  const q = `[out:json][timeout:25];way(around:30,${line})["highway"]["name"];out geom;`;
  let last = "";
  for (const url of OVERPASS()) {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), 20_000);
    try {
      const res = await fetch(url, {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded", "user-agent": "RunKup/1.0 (+https://runkup.com)" },
        body: `data=${encodeURIComponent(q)}`,
        signal: ctl.signal,
      });
      const txt = await res.text();
      if (res.ok && txt.startsWith("{")) return waysFromOverpass(JSON.parse(txt));
      last = `${new URL(url).host} ${res.status}`;
    } catch (e) {
      last = `${new URL(url).host} ${e instanceof Error ? e.message : e}`;
    } finally {
      clearTimeout(timer);
    }
  }
  console.error("[ops-roads] overpass", last);
  throw new ApiError(502, "osm_unavailable", "เซิร์ฟเวอร์ชื่อถนน (OpenStreetMap) ไม่ว่างตอนนี้ ลองใหม่อีกครั้งในอีกสักครู่ ทางเลี้ยวยังใช้ได้โดยไม่มีชื่อถนน");
}

// โหมดทดสอบ: แต่ละช่วงระหว่างจุดยอดของเส้นทางเป็น "ถนนทดสอบ N"
function mockWays(coords: LngLat[]): RoadWay[] {
  return coords.slice(1).map((p, i) => ({ name: `ถนนทดสอบ ${i + 1}`, coords: [coords[i], p] }));
}

export async function refreshRouteRoads(eventId: number, distanceId: number): Promise<RouteRow> {
  const [r] = await db.select().from(routes).where(and(eq(routes.eventId, eventId), eq(routes.distanceId, distanceId))).limit(1);
  if (!r) throw new ApiError(404, "not_found", "ระยะนี้ยังไม่มีเส้นทาง");
  const ways = await fetchRoadWays(r.coordinates as LngLat[]);
  const [row] = await db.update(routes).set({ roadWays: ways, roadWaysAt: new Date() }).where(eq(routes.id, r.id)).returning();
  return row;
}

// หลังบันทึกเส้นทาง: ดึงชื่อถนนเบื้องหลัง (ไม่ให้ผู้จัดรอ) — พลาดได้ กดดึงใหม่เองได้
export function refreshRouteRoadsLater(eventId: number, distanceId: number) {
  void refreshRouteRoads(eventId, distanceId).catch(() => {});
}

export const guideOf = (r: Pick<RouteRow, "coordinates" | "roadWays">): RouteGuide | null => analyzeRoute(r.coordinates as LngLat[], (r.roadWays ?? []) as RoadWay[]);
