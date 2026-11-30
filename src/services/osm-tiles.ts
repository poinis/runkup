import { VectorTile } from "@mapbox/vector-tile";
import Pbf from "pbf";
import type { LngLat } from "@/lib/ops-geo";
import { samplePath, type RoadWay } from "@/lib/ops-turns";

// ชื่อถนนจากไทล์แผนที่ OpenFreeMap (ชุดเดียวกับแผนที่ในเว็บ, CDN ไม่มีคิว) ชั้น transportation_name ที่ซูม 14
const TILEJSON = "https://tiles.openfreemap.org/planet";
const Z = 14;
const MAX_TILES = 150;
let tileUrl: { url: string; at: number } | null = null;

async function tileTemplate(): Promise<string> {
  if (tileUrl && Date.now() - tileUrl.at < 3_600_000) return tileUrl.url;
  const r = await fetch(TILEJSON, { signal: AbortSignal.timeout(15_000) });
  const j = (await r.json()) as { tiles?: string[] };
  if (!j.tiles?.[0]) throw new Error("tilejson");
  tileUrl = { url: j.tiles[0], at: Date.now() };
  return tileUrl.url;
}

const tileOf = ([lng, lat]: LngLat): [number, number] => {
  const n = 2 ** Z;
  const x = Math.floor(((lng + 180) / 360) * n);
  const r = (lat * Math.PI) / 180;
  const y = Math.floor(((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * n);
  return [x, y];
};

// ไทล์ทุกแผ่นที่เส้นทางผ่าน (+ แผ่นข้างเคียงเมื่อเส้นอยู่ใกล้ขอบ)
function tilesFor(coords: LngLat[]): [number, number][] {
  const set = new Map<string, [number, number]>();
  for (const p of samplePath(coords, 0.1, 2000))
    for (const [dx, dy] of [
      [0, 0],
      [0.0006, 0],
      [-0.0006, 0],
      [0, 0.0006],
      [0, -0.0006],
    ]) {
      const t = tileOf([p[0] + dx, p[1] + dy]);
      set.set(t.join("/"), t);
    }
  return [...set.values()];
}

export async function roadWaysFromTiles(coords: LngLat[]): Promise<RoadWay[]> {
  const tiles = tilesFor(coords);
  if (tiles.length > MAX_TILES) throw new Error(`route too large (${tiles.length} tiles)`);
  const tpl = await tileTemplate();
  // เก็บเฉพาะเส้นที่กรอบทับกรอบเส้นทาง (+~150 ม.) — คัดละเอียดอีกทีตอนหาชื่อถนน
  const M = 0.0015;
  const bb = coords.reduce((b, [x, y]) => [Math.min(b[0], x), Math.min(b[1], y), Math.max(b[2], x), Math.max(b[3], y)], [180, 90, -180, -90]);
  const overlaps = (c: LngLat[]) => {
    const xs = c.map((p) => p[0]);
    const ys = c.map((p) => p[1]);
    return Math.max(...xs) >= bb[0] - M && Math.min(...xs) <= bb[2] + M && Math.max(...ys) >= bb[1] - M && Math.min(...ys) <= bb[3] + M;
  };
  const out: RoadWay[] = [];
  const queue = [...tiles];
  const worker = async () => {
    for (let t = queue.shift(); t; t = queue.shift()) {
      const [x, y] = t;
      const res = await fetch(tpl.replace("{z}", String(Z)).replace("{x}", String(x)).replace("{y}", String(y)), { signal: AbortSignal.timeout(15_000) });
      if (!res.ok) continue;
      const vt = new VectorTile(new Pbf(new Uint8Array(await res.arrayBuffer())));
      const layer = vt.layers.transportation_name;
      if (!layer) continue;
      for (let i = 0; i < layer.length; i++) {
        const f = layer.feature(i);
        const name = String(f.properties["name:th"] || f.properties.name || "").trim();
        if (!name) continue;
        const g = f.toGeoJSON(x, y, Z).geometry;
        const lines = g.type === "LineString" ? [g.coordinates] : g.type === "MultiLineString" ? g.coordinates : [];
        for (const l of lines as number[][][]) {
          const c = l.map((p) => [Math.round(p[0] * 1e6) / 1e6, Math.round(p[1] * 1e6) / 1e6] as LngLat);
          if (c.length > 1 && overlaps(c)) out.push({ name: name.slice(0, 120), coords: c });
        }
      }
    }
  };
  await Promise.all(Array.from({ length: 6 }, worker));
  return out;
}
