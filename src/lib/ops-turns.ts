import { segKm, type LngLat } from "./ops-geo";

// หาทางเลี้ยวบนเส้นทาง + ตั้งชื่อถนนจาก OSM (ยกจาก RunOps turns.js)
// ไม่มีชื่อถนนก็ยังหาทางเลี้ยวได้ (ชื่อ = null)

export type RoadWay = { name: string; coords: LngLat[] };
export type Turn = { km: number; angle: number; dir: "L" | "R" | "U"; text: string; pt: LngLat; headingAfter: number; roads: string[]; from: string | null; to: string | null };
export type RouteGuide = { total: number; loop: boolean; start: { pt: LngLat; heading: number; compass: string; road: string | null }; finish: { pt: LngLat; road: string | null }; turns: Turn[]; named: boolean };

// ทิศ 0 = เหนือ ตามเข็มนาฬิกา
export const heading = (a: LngLat, b: LngLat) => ((Math.atan2((b[0] - a[0]) * Math.cos((a[1] * Math.PI) / 180), b[1] - a[1]) * 180) / Math.PI + 360) % 360;
const DIR8 = ["เหนือ", "ตะวันออกเฉียงเหนือ", "ตะวันออก", "ตะวันออกเฉียงใต้", "ใต้", "ตะวันตกเฉียงใต้", "ตะวันตก", "ตะวันตกเฉียงเหนือ"];
export const compass = (deg: number) => DIR8[Math.round((((deg % 360) + 360) % 360) / 45) % 8];

function distToSegM(p: LngLat, a: LngLat, b: LngLat) {
  const kx = 111.32 * Math.cos((p[1] * Math.PI) / 180);
  const ky = 110.57;
  const px = (p[0] - a[0]) * kx;
  const py = (p[1] - a[1]) * ky;
  const bx = (b[0] - a[0]) * kx;
  const by = (b[1] - a[1]) * ky;
  const l2 = bx * bx + by * by || 1e-9;
  const t = Math.max(0, Math.min(1, (px * bx + py * by) / l2));
  return Math.hypot(px - t * bx, py - t * by) * 1000;
}

export function roadsNear(ways: RoadWay[], pt: LngLat, maxM = 40): string[] {
  const best = new Map<string, number>();
  for (const w of ways)
    for (let i = 1; i < w.coords.length; i++) {
      const d = distToSegM(pt, w.coords[i - 1], w.coords[i]);
      if (d <= maxM && (!best.has(w.name) || best.get(w.name)! > d)) best.set(w.name, d);
    }
  return [...best.entries()].sort((x, y) => x[1] - y[1]).map((x) => x[0]);
}

export function analyzeRoute(C: LngLat[], ways: RoadWay[] = [], { minAngle = 45, mergeKm = 0.12 } = {}): RouteGuide | null {
  if (!C || C.length < 2) return null;
  const cum = [0];
  for (let i = 1; i < C.length; i++) cum.push(cum[i - 1] + segKm(C[i - 1], C[i]));
  const total = cum[cum.length - 1];
  // ถนนก่อน/หลังแยก = ถนนที่ใกล้จุดห่างจากแยก ~60 ม.
  const roadAt = (i: number, dir: 1 | -1) => {
    const target = cum[i] + dir * 0.06;
    for (let k = i + dir; k >= 0 && k < C.length; k += dir) if (dir > 0 ? cum[k] >= target : cum[k] <= target) return roadsNear(ways, C[k], 35)[0] ?? null;
    return null;
  };
  const raw: { i: number; km: number; angle: number; d: number; pt: LngLat; h2: number }[] = [];
  for (let i = 1; i < C.length - 1; i++) {
    let j = i - 1;
    while (j > 0 && cum[i] - cum[j] < 0.04) j--;
    let k = i + 1;
    while (k < C.length - 1 && cum[k] - cum[i] < 0.04) k++;
    const h1 = heading(C[j], C[i]);
    const h2 = heading(C[i], C[k]);
    const d = ((h2 - h1 + 540) % 360) - 180; // + = ขวา, - = ซ้าย
    if (Math.abs(d) >= minAngle) raw.push({ i, km: cum[i], angle: Math.abs(d), d, pt: C[i], h2 });
  }
  // โค้งเดียวที่มีหลายจุดยอด → เก็บมุมที่แรงสุดในรัศมี mergeKm
  const merged: typeof raw = [];
  for (const t of [...raw].sort((x, y) => y.angle - x.angle)) if (!merged.some((m) => segKm(m.pt, t.pt) < mergeKm)) merged.push(t);
  merged.sort((x, y) => x.km - y.km);
  const turns: Turn[] = merged.map((t) => {
    const dir = t.angle > 150 ? "U" : t.d > 0 ? "R" : "L";
    return {
      km: Math.round(t.km * 100) / 100,
      angle: Math.round(t.angle),
      dir,
      text: dir === "U" ? "กลับตัว" : dir === "L" ? "เลี้ยวซ้าย" : "เลี้ยวขวา",
      pt: t.pt,
      headingAfter: Math.round(t.h2),
      roads: roadsNear(ways, t.pt),
      from: roadAt(t.i, -1),
      to: roadAt(t.i, 1),
    };
  });
  const h0 = heading(C[0], C[Math.min(C.length - 1, 5)]);
  return {
    total: Math.round(total * 100) / 100,
    loop: segKm(C[0], C[C.length - 1]) < 0.05,
    start: { pt: C[0], heading: Math.round(h0), compass: compass(h0), road: roadsNear(ways, C[0], 50)[0] ?? null },
    finish: { pt: C[C.length - 1], road: roadsNear(ways, C[C.length - 1], 50)[0] ?? null },
    turns,
    named: ways.length > 0,
  };
}

// ข้อความทางเลี้ยว เช่น "เลี้ยวขวาเข้า ถนนพระราม 4" — ไม่บอกถนนถ้ายังอยู่ถนนเดิม
export const turnLabel = (t: Pick<Turn, "text" | "to" | "from">) => `${t.text}${t.to && t.to !== t.from ? `เข้า ${t.to}` : ""}`;
export const turnArrow = (t: Pick<Turn, "dir">) => (t.dir === "U" ? "↩" : t.dir === "L" ? "↰" : "↱");

// แปลงผลลัพธ์ Overpass (out geom) เป็น RoadWay[]
export function waysFromOverpass(json: unknown): RoadWay[] {
  const els = (json as { elements?: { type?: string; tags?: { name?: string; "name:th"?: string }; geometry?: { lat: number; lon: number }[] }[] })?.elements ?? [];
  return els
    .filter((e) => e.type === "way" && (e.tags?.["name:th"] || e.tags?.name) && Array.isArray(e.geometry) && e.geometry.length > 1)
    .map((e) => ({ name: (e.tags!["name:th"] || e.tags!.name)!.slice(0, 120), coords: e.geometry!.map((g) => [Math.round(g.lon * 1e6) / 1e6, Math.round(g.lat * 1e6) / 1e6] as LngLat) }));
}

// จุดตัวอย่างตามเส้นทางทุก ~stepKm (ไว้ทำ query around: ของ Overpass ให้สั้น)
export function samplePath(C: LngLat[], stepKm = 0.05, max = 400): LngLat[] {
  if (C.length < 2) return C;
  const out: LngLat[] = [C[0]];
  let acc = 0;
  for (let i = 1; i < C.length; i++) {
    acc += segKm(C[i - 1], C[i]);
    if (acc >= stepKm) {
      out.push(C[i]);
      acc = 0;
    }
  }
  out.push(C[C.length - 1]);
  if (out.length <= max) return out;
  const k = Math.ceil(out.length / max);
  return out.filter((_, i) => i % k === 0 || i === out.length - 1);
}
