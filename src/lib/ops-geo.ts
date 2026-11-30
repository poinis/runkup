// เรขาคณิตสำหรับ Ops Room (ใช้ได้ทั้ง client และ server) — ยกจาก RunOps event.js / routefx.js
export type LngLat = [number, number];

const R = 6371;
export function segKm(a: LngLat, b: LngLat): number {
  const rad = Math.PI / 180;
  const dLat = (b[1] - a[1]) * rad;
  const dLng = (b[0] - a[0]) * rad;
  const s = Math.sin(dLat / 2) ** 2 + Math.cos(a[1] * rad) * Math.cos(b[1] * rad) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(s));
}

export function lineKm(c: LngLat[]): number {
  let d = 0;
  for (let i = 1; i < c.length; i++) d += segKm(c[i - 1], c[i]);
  return d;
}

// จุดทุก 1 กม. ตามเส้น
export function kmMarks(coords: LngLat[]): { km: number; at: LngLat }[] {
  const out: { km: number; at: LngLat }[] = [];
  let acc = 0;
  let next = 1;
  for (let i = 1; i < coords.length; i++) {
    const d = segKm(coords[i - 1], coords[i]);
    while (d > 0 && acc + d >= next) {
      const t = (next - acc) / d;
      out.push({ km: next, at: [coords[i - 1][0] + (coords[i][0] - coords[i - 1][0]) * t, coords[i - 1][1] + (coords[i][1] - coords[i - 1][1]) * t] });
      next++;
    }
    acc += d;
  }
  return out;
}

export const isLoop = (c: LngLat[]) => c.length > 2 && segKm(c[0], c[c.length - 1]) < 0.05;

// ฉายจุดลงเส้น: ระยะจากเส้น (ม.) + ตำแหน่งตามเส้น (กม.) — ใช้คำนวณ km_mark ของ Station
export function projectOnLine(p: LngLat, coords: LngLat[]): { offM: number; km: number } | null {
  if (coords.length < 2) return null;
  const k = Math.cos((p[1] * Math.PI) / 180);
  let best: { offM: number; km: number } | null = null;
  let acc = 0;
  for (let i = 1; i < coords.length; i++) {
    const a = coords[i - 1];
    const b = coords[i];
    const ax = (a[0] - p[0]) * k;
    const ay = a[1] - p[1];
    const bx = (b[0] - p[0]) * k;
    const by = b[1] - p[1];
    const dx = bx - ax;
    const dy = by - ay;
    const len2 = dx * dx + dy * dy;
    const t = len2 > 0 ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / len2)) : 0;
    const q: LngLat = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
    const offM = segKm(p, q) * 1000;
    const seg = segKm(a, b);
    if (!best || offM < best.offM) best = { offM, km: acc + seg * t };
    acc += seg;
  }
  return best;
}

// สีต่อระยะ (เรียงตามลำดับระยะ)
export const DISTANCE_COLORS = ["#ff6a13", "#1e7bf2", "#16a34a", "#9333ea", "#e11d48", "#0891b2", "#ca8a04", "#334155"];
