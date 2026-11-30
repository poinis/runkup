import FitParser from "fit-file-parser";
import { ApiError } from "./api";

// อ่านไฟล์จากนาฬิกา (GPX / TCX / FIT) → จุดเวลา-พิกัด → สรุประยะ เวลา เพซ ความชัน หัวใจ
export type TrackPoint = { lat: number; lng: number; t: number; ele?: number; hr?: number; dist?: number };
export type LngLat = [number, number];

export type TrackSummary = {
  source: "gpx" | "tcx" | "fit";
  name: string | null;
  device: string | null;
  startedAt: Date;
  distanceM: number;
  movingTimeSec: number;
  elapsedTimeSec: number;
  elevationGainM: number | null;
  avgHr: number | null;
  maxHr: number | null;
  calories: number | null;
  coordinates: LngLat[];
  splits: { km: number; sec: number; partialM?: number }[];
};

export const MAX_TRACK_BYTES = 25 * 1024 * 1024;

const R = 6371000;
function haversine(aLat: number, aLng: number, bLat: number, bLng: number): number {
  const toRad = (x: number) => (x * Math.PI) / 180;
  const dLat = toRad(bLat - aLat);
  const dLng = toRad(bLng - aLng);
  const s = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(aLat)) * Math.cos(toRad(bLat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(s));
}

export function detectFormat(filename: string, buf: Buffer): "gpx" | "tcx" | "fit" | null {
  const ext = filename.toLowerCase().split(".").pop();
  if (ext === "fit" || (buf.length > 12 && buf.toString("ascii", 8, 12) === ".FIT")) return "fit";
  const head = buf.toString("utf8", 0, Math.min(buf.length, 2000));
  if (ext === "gpx" || /<gpx\b/i.test(head)) return "gpx";
  if (ext === "tcx" || /<TrainingCenterDatabase\b/i.test(head)) return "tcx";
  return null;
}

// ---------- GPX ----------
function parseGpxPoints(xml: string): { points: TrackPoint[]; name: string | null; device: string | null } {
  const points: TrackPoint[] = [];
  const re = /<trkpt\b([^>]*)>([\s\S]*?)<\/trkpt>/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(xml))) {
    const attrs = m[1];
    const body = m[2];
    const lat = Number(/\blat="(-?[\d.]+)"/.exec(attrs)?.[1]);
    const lng = Number(/\blon="(-?[\d.]+)"/.exec(attrs)?.[1]);
    const time = /<time>([^<]+)<\/time>/.exec(body)?.[1];
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || !time) continue;
    const t = Date.parse(time);
    if (!Number.isFinite(t)) continue;
    const ele = /<ele>(-?[\d.]+)<\/ele>/.exec(body)?.[1];
    const hr = /<(?:gpxtpx:|ns3:)?hr>(\d+)<\/(?:gpxtpx:|ns3:)?hr>/.exec(body)?.[1];
    points.push({ lat, lng, t, ele: ele ? Number(ele) : undefined, hr: hr ? Number(hr) : undefined });
  }
  const name = /<trk>[\s\S]*?<name>([^<]{1,120})<\/name>/.exec(xml)?.[1]?.trim() ?? null;
  const device = /<creator>([^<]{1,80})<\/creator>/.exec(xml)?.[1]?.trim() ?? /\bcreator="([^"]{1,80})"/.exec(xml)?.[1]?.trim() ?? null;
  return { points, name, device };
}

// ---------- TCX ----------
function parseTcxPoints(xml: string): { points: TrackPoint[]; name: string | null; device: string | null; calories: number | null } {
  const points: TrackPoint[] = [];
  const re = /<Trackpoint>([\s\S]*?)<\/Trackpoint>/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(xml))) {
    const b = m[1];
    const time = /<Time>([^<]+)<\/Time>/.exec(b)?.[1];
    const lat = Number(/<LatitudeDegrees>(-?[\d.]+)<\/LatitudeDegrees>/.exec(b)?.[1]);
    const lng = Number(/<LongitudeDegrees>(-?[\d.]+)<\/LongitudeDegrees>/.exec(b)?.[1]);
    if (!time || !Number.isFinite(lat) || !Number.isFinite(lng)) continue;
    const t = Date.parse(time);
    if (!Number.isFinite(t)) continue;
    const ele = /<AltitudeMeters>(-?[\d.]+)<\/AltitudeMeters>/.exec(b)?.[1];
    const dist = /<DistanceMeters>([\d.]+)<\/DistanceMeters>/.exec(b)?.[1];
    const hr = /<HeartRateBpm>\s*<Value>(\d+)<\/Value>/.exec(b)?.[1];
    points.push({ lat, lng, t, ele: ele ? Number(ele) : undefined, hr: hr ? Number(hr) : undefined, dist: dist ? Number(dist) : undefined });
  }
  const name = /<Activity\b[^>]*Sport="([^"]{1,40})"/.exec(xml)?.[1] ?? null;
  const device = /<Creator[^>]*>\s*<Name>([^<]{1,80})<\/Name>/.exec(xml)?.[1]?.trim() ?? null;
  let calories: number | null = null;
  const calRe = /<Calories>(\d+)<\/Calories>/g;
  let c: RegExpExecArray | null;
  while ((c = calRe.exec(xml))) calories = (calories ?? 0) + Number(c[1]);
  return { points, name, device, calories };
}

// ---------- FIT ----------
type FitRecord = { timestamp?: Date; position_lat?: number; position_long?: number; altitude?: number; enhanced_altitude?: number; heart_rate?: number; distance?: number };
type FitSession = { total_distance?: number; total_timer_time?: number; total_elapsed_time?: number; total_ascent?: number; avg_heart_rate?: number; max_heart_rate?: number; total_calories?: number; start_time?: Date };
type FitData = { records?: FitRecord[]; sessions?: FitSession[]; file_id?: { manufacturer?: string; product_name?: string; product?: number | string }; device_infos?: { manufacturer?: string; product_name?: string }[] };

function parseFit(buf: Buffer): Promise<{ points: TrackPoint[]; session: FitSession | null; device: string | null }> {
  return new Promise((resolve, reject) => {
    const parser = new FitParser({ force: true, speedUnit: "m/s", lengthUnit: "m", temperatureUnit: "celsius", elapsedRecordField: false, mode: "list" });
    const ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer;
    parser.parse(ab, (err: unknown, raw: unknown) => {
      if (err || !raw) return reject(err ?? new Error("empty fit"));
      const data = raw as FitData;
      const points: TrackPoint[] = [];
      for (const r of data.records ?? []) {
        if (!r.timestamp || typeof r.position_lat !== "number" || typeof r.position_long !== "number") continue;
        points.push({
          lat: r.position_lat,
          lng: r.position_long,
          t: r.timestamp.getTime(),
          ele: r.enhanced_altitude ?? r.altitude,
          hr: r.heart_rate,
          dist: r.distance,
        });
      }
      const fid = data.file_id;
      const di = data.device_infos?.[0];
      const device = [fid?.manufacturer ?? di?.manufacturer, fid?.product_name ?? di?.product_name].filter(Boolean).join(" ") || null;
      resolve({ points, session: data.sessions?.[0] ?? null, device });
    });
  });
}

// ---------- สรุป ----------
// ลดจำนวนจุดให้พอวาดเส้น (ไม่เกิน max)
export function thinCoords(coords: LngLat[], max = 1500): LngLat[] {
  if (coords.length <= max) return coords;
  const step = Math.ceil(coords.length / max);
  const out = coords.filter((_, i) => i % step === 0);
  if (out[out.length - 1] !== coords[coords.length - 1]) out.push(coords[coords.length - 1]);
  return out;
}

const MOVING_MIN_SPEED = 0.5; // m/s ต่ำกว่านี้ถือว่าหยุด (ไฟแดง/พัก)
const MAX_GAP_SEC = 600; // ช่องว่างเวลาเกินนี้ (นาฬิกา pause) ไม่นับเป็นเวลาเคลื่อนที่

export function summarizePoints(points: TrackPoint[]): Omit<TrackSummary, "source" | "name" | "device" | "calories"> {
  if (points.length < 2) throw new ApiError(400, "bad_request", "ไฟล์ไม่มีข้อมูล GPS พอจะคำนวณ (ต้องมีอย่างน้อย 2 จุด)");
  points.sort((a, b) => a.t - b.t);
  let dist = 0;
  let moving = 0;
  let gain = 0;
  let lastEle: number | undefined;
  const hrs: number[] = [];
  const splits: { km: number; sec: number; partialM?: number }[] = [];
  let kmStartDist = 0;
  let kmStartT = points[0].t;
  const useDeviceDist = points.filter((p) => typeof p.dist === "number").length > points.length * 0.9;

  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1];
    const b = points[i];
    const dt = (b.t - a.t) / 1000;
    const dd = useDeviceDist && typeof a.dist === "number" && typeof b.dist === "number" ? Math.max(0, b.dist - a.dist) : haversine(a.lat, a.lng, b.lat, b.lng);
    if (dt <= 0) continue;
    if (dt <= MAX_GAP_SEC && dd / dt >= MOVING_MIN_SPEED) moving += dt;
    dist += dd;
    if (typeof b.ele === "number") {
      if (typeof lastEle === "number" && b.ele - lastEle >= 1) gain += b.ele - lastEle;
      if (typeof lastEle !== "number" || Math.abs(b.ele - lastEle) >= 1) lastEle = b.ele;
    }
    if (typeof b.hr === "number" && b.hr > 0) hrs.push(b.hr);
    // แบ่งกิโล: เวลาเดินผ่านหลักกิโลถัดไป (เฉลี่ยภายในช่วง)
    while (dist - kmStartDist >= 1000) {
      const over = dist - kmStartDist - 1000;
      const frac = dd > 0 ? 1 - over / dd : 1;
      const tCross = a.t + (b.t - a.t) * frac;
      splits.push({ km: splits.length + 1, sec: Math.round((tCross - kmStartT) / 1000) });
      kmStartDist += 1000;
      kmStartT = tCross;
    }
  }
  const tail = dist - kmStartDist;
  if (tail >= 50) splits.push({ km: splits.length + 1, sec: Math.round((points[points.length - 1].t - kmStartT) / 1000), partialM: Math.round(tail) });

  const elapsed = Math.round((points[points.length - 1].t - points[0].t) / 1000);
  const hasEle = points.some((p) => typeof p.ele === "number");
  return {
    startedAt: new Date(points[0].t),
    distanceM: Math.round(dist),
    movingTimeSec: Math.round(moving) || elapsed,
    elapsedTimeSec: elapsed,
    elevationGainM: hasEle ? Math.round(gain) : null,
    avgHr: hrs.length ? Math.round(hrs.reduce((s, h) => s + h, 0) / hrs.length) : null,
    maxHr: hrs.length ? Math.max(...hrs) : null,
    coordinates: thinCoords(points.map((p) => [Number(p.lng.toFixed(6)), Number(p.lat.toFixed(6))] as LngLat)),
    splits,
  };
}

export async function parseTrackFile(filename: string, buf: Buffer): Promise<TrackSummary> {
  if (buf.length > MAX_TRACK_BYTES) throw new ApiError(400, "bad_request", "ไฟล์ใหญ่เกิน 25MB");
  const fmt = detectFormat(filename, buf);
  if (!fmt) throw new ApiError(400, "bad_request", "รองรับเฉพาะไฟล์ GPX, TCX หรือ FIT");
  if (fmt === "gpx") {
    const { points, name, device } = parseGpxPoints(buf.toString("utf8"));
    return { source: "gpx", name, device, calories: null, ...summarizePoints(points) };
  }
  if (fmt === "tcx") {
    const { points, name, device, calories } = parseTcxPoints(buf.toString("utf8"));
    return { source: "tcx", name, device, calories, ...summarizePoints(points) };
  }
  let parsed: Awaited<ReturnType<typeof parseFit>>;
  try {
    parsed = await parseFit(buf);
  } catch {
    throw new ApiError(400, "bad_request", "อ่านไฟล์ FIT ไม่ได้");
  }
  const s = summarizePoints(parsed.points);
  const ses = parsed.session;
  // FIT มี session สรุปจากนาฬิกา — เชื่อนาฬิกามากกว่าคำนวณเอง
  return {
    source: "fit",
    name: null,
    device: parsed.device,
    calories: ses?.total_calories ?? null,
    ...s,
    distanceM: ses?.total_distance ? Math.round(ses.total_distance) : s.distanceM,
    movingTimeSec: ses?.total_timer_time ? Math.round(ses.total_timer_time) : s.movingTimeSec,
    elapsedTimeSec: ses?.total_elapsed_time ? Math.round(ses.total_elapsed_time) : s.elapsedTimeSec,
    elevationGainM: typeof ses?.total_ascent === "number" ? Math.round(ses.total_ascent) : s.elevationGainM,
    avgHr: ses?.avg_heart_rate ?? s.avgHr,
    maxHr: ses?.max_heart_rate ?? s.maxHr,
    startedAt: ses?.start_time ?? s.startedAt,
  };
}

// ชื่อกิจกรรมอัตโนมัติจากเวลาเริ่ม (เวลาไทย)
export function defaultTitle(startedAt: Date): string {
  const h = Number(new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Bangkok", hour: "2-digit", hour12: false }).format(startedAt));
  if (h < 5) return "วิ่งดึก";
  if (h < 11) return "วิ่งเช้า";
  if (h < 16) return "วิ่งกลางวัน";
  if (h < 20) return "วิ่งเย็น";
  return "วิ่งค่ำ";
}
