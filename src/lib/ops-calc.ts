import { segKm, type LngLat } from "./ops-geo";

// ตัวคำนวณของใช้และกำลังคน (ยกจาก RunOps calc.js): นับนักวิ่งที่ผ่านแต่ละจุดจากเส้นทางจริง แล้วคูณสูตร
// ค่าตั้งต้นแก้ได้ต่องาน (events.ops_plan_params)

export const PLAN_DEFAULTS = {
  water_interval_km: [2, "กม. ระหว่างจุดน้ำ (อากาศร้อนใช้ 2, เย็นใช้ 2.5)", "น้ำ"],
  cups_per_runner: [1.5, "แก้วต่อนักวิ่ง 1 คนต่อจุด", "น้ำ"],
  reserve_pct: [15, "% สำรอง", "น้ำ"],
  cup_ml: [150, "มล. ที่เติมต่อแก้ว", "น้ำ"],
  bottle_l: [1.5, "ลิตรต่อขวดน้ำที่สั่ง", "น้ำ"],
  electrolyte_from_km: [5, "เริ่มมีเกลือแร่ตั้งแต่ กม.", "น้ำ"],
  electrolyte_pct: [40, "% ของแก้วที่เป็นเกลือแร่ (จุดที่มี)", "น้ำ"],
  ice_kg_per_l: [0.5, "กก. น้ำแข็งต่อน้ำ 1 ลิตร", "น้ำ"],
  runners_per_table: [250, "นักวิ่งที่ผ่านต่อโต๊ะ 1 ตัว", "อุปกรณ์"],
  min_tables: [2, "โต๊ะขั้นต่ำต่อจุด", "อุปกรณ์"],
  tables_per_tent: [4, "โต๊ะต่อเต็นท์ 1 หลัง", "อุปกรณ์"],
  cups_per_bin: [300, "แก้วต่อถังขยะ 1 ใบ", "อุปกรณ์"],
  min_bins: [4, "ถังขยะขั้นต่ำต่อจุด", "อุปกรณ์"],
  bags_per_bin: [3, "ถุงขยะต่อถัง", "อุปกรณ์"],
  runners_per_vol: [75, "นักวิ่งที่ผ่านต่ออาสา 1 คน (จุดน้ำ)", "คน"],
  min_vol: [3, "อาสาขั้นต่ำต่อจุดน้ำ", "คน"],
  medical_interval_km: [5, "กม. ระหว่างจุดพยาบาล", "แพทย์"],
  runners_per_ambulance: [1500, "นักวิ่งต่อรถพยาบาล 1 คัน", "แพทย์"],
  min_ambulance: [1, "รถพยาบาลขั้นต่ำ", "แพทย์"],
  bike_per_km: [5, "กม. ของเส้นทางต่อจักรยานแพทย์ 1 คัน", "แพทย์"],
  runners_per_toilet: [120, "นักวิ่งต่อห้องน้ำ 1 ห้อง (จุดปล่อยตัว)", "เส้นชัย"],
  photographers_base: [2, "ช่างภาพที่เส้นชัย", "เส้นชัย"],
  photographers_per_1000: [1, "ช่างภาพบนเส้นทางต่อ 1,000 คน", "เส้นชัย"],
  near_m: [120, "เมตร: ถือว่าเส้นทางผ่านจุด", "ระบบ"],
} as const satisfies Record<string, readonly [number, string, string]>;
export type PlanKey = keyof typeof PLAN_DEFAULTS;
export type PlanParams = Record<PlanKey, number>;

// ของที่ส่งถึงจุด: key ตรงกับคอลัมน์ผลลัพธ์ของ computePlan
export const SUPPLY_ITEMS = {
  water_l: ["น้ำเปล่า", "ลิตร"],
  elec_l: ["เกลือแร่ (ผสมแล้ว)", "ลิตร"],
  bottles: ["น้ำขวด", "ขวด"],
  ice_kg: ["น้ำแข็ง", "กก."],
  cups: ["แก้ว", "ใบ"],
  tables: ["โต๊ะ", "ตัว"],
  tents: ["เต็นท์", "หลัง"],
  bins: ["ถังขยะ", "ใบ"],
  bags: ["ถุงขยะ", "ใบ"],
} as const;
export type SupplyKey = keyof typeof SUPPLY_ITEMS;
export const SUPPLY_KEYS = Object.keys(SUPPLY_ITEMS) as SupplyKey[];
export function itemLabel(item: string): { name: string; unit: string } {
  const k = SUPPLY_ITEMS[item as SupplyKey];
  return k ? { name: k[0], unit: k[1] } : { name: item.replace(/^other:/, ""), unit: "" };
}

export function planParams(saved: Record<string, unknown> | null | undefined): PlanParams {
  const out = {} as PlanParams;
  for (const k of Object.keys(PLAN_DEFAULTS) as PlanKey[]) {
    const raw = saved?.[k];
    const v = raw != null && raw !== "" ? Number(raw) : PLAN_DEFAULTS[k][0];
    out[k] = Number.isFinite(v) ? v : PLAN_DEFAULTS[k][0];
  }
  return out;
}

const lineKm = (c: LngLat[]) => c.reduce((s, p, i) => (i ? s + segKm(c[i - 1], p) : 0), 0);

// ระยะจากจุดถึง "ช่วงเส้น" (เส้นจาก GPX จุดห่างกันได้เป็นร้อยเมตร)
function segDist(p: LngLat, a: LngLat, b: LngLat) {
  const kx = 111.32 * Math.cos((p[1] * Math.PI) / 180);
  const ky = 110.57;
  const px = (p[0] - a[0]) * kx;
  const py = (p[1] - a[1]) * ky;
  const bx = (b[0] - a[0]) * kx;
  const by = (b[1] - a[1]) * ky;
  const l2 = bx * bx + by * by || 1e-12;
  const t = Math.max(0, Math.min(1, (px * bx + py * by) / l2));
  return { d: Math.hypot(px - t * bx, py - t * by), t };
}

// เส้นทาง "ผ่าน" จุดกี่ครั้ง (เข้าใกล้ ≤ nearKm แล้วออกห่าง) คืน กม. ที่ผ่านแต่ละครั้ง
export function passes(coords: LngLat[], pt: LngLat, nearKm: number): number[] {
  const out: number[] = [];
  let inside = false;
  let acc = 0;
  let best = { d: 0, km: 0 };
  for (let i = 1; i < coords.length; i++) {
    const seg = segKm(coords[i - 1], coords[i]);
    const { d, t } = segDist(pt, coords[i - 1], coords[i]);
    const at = acc + seg * t;
    if (d <= nearKm) {
      if (!inside) {
        inside = true;
        best = { d, km: at };
      } else if (Math.abs(at - best.km) > Math.max(0.5, nearKm * 3)) {
        // ใกล้ต่อเนื่องแต่ กม. กระโดดไกล (กลับตัวบนช่วงเดียวกัน) = ผ่านอีกครั้ง
        out.push(best.km);
        best = { d, km: at };
      } else if (d < best.d) best = { d, km: at };
    } else if (inside) {
      inside = false;
      out.push(best.km);
    }
    acc += seg;
  }
  if (inside) out.push(best.km);
  return out;
}

export type PlanDistance = { id: number; label: string; runners: number; runnersSource: "registrations" | "quota" | "none"; coords: LngLat[] };
export type PlanStation = { id: number; code: string | null; name: string; kind: string; team: string; kmMark: number | null; needCount: number; lng: number; lat: number };
export type PlanRow = {
  id: number;
  code: string | null;
  name: string;
  kind: string;
  team: string;
  kmMark: number | null;
  needCount: number;
  runnersThrough: number;
  through: { label: string; runners: number; passes: number; atKm: number[] }[];
  cups?: number;
  cupsWater?: number;
  cupsElec?: number;
  water_l?: number;
  elec_l?: number;
  bottles?: number;
  ice_kg?: number;
  tables?: number;
  tents?: number;
  bins?: number;
  bags?: number;
  vol?: number;
};

export function computePlan(distances: PlanDistance[], stations: PlanStation[], saved?: Record<string, unknown> | null) {
  const P = planParams(saved);
  const routes = distances.filter((d) => d.coords.length > 1).map((d) => ({ ...d, len: lineKm(d.coords) }));
  const totalRunners = distances.reduce((s, d) => s + (d.runners || 0), 0);
  const longest = Math.max(0, ...routes.map((r) => r.len));
  const ceil = Math.ceil;
  const rows: PlanRow[] = stations.map((p) => {
    const through: PlanRow["through"] = [];
    let runners = 0;
    for (const d of routes) {
      const ps = passes(d.coords, [p.lng, p.lat], P.near_m / 1000);
      if (ps.length) {
        through.push({ label: d.label, runners: d.runners || 0, passes: ps.length, atKm: ps.map((x) => Math.round(x * 10) / 10) });
        runners += (d.runners || 0) * ps.length;
      }
    }
    const row: PlanRow = { id: p.id, code: p.code, name: p.name, kind: p.kind, team: p.team, kmMark: p.kmMark, needCount: p.needCount, runnersThrough: runners, through };
    if (p.kind === "water") {
      const cups = ceil(runners * P.cups_per_runner * (1 + P.reserve_pct / 100));
      const elec = (p.kmMark ?? 0) >= P.electrolyte_from_km;
      const cupsElec = elec ? ceil((cups * P.electrolyte_pct) / 100) : 0;
      const cupsWater = cups - cupsElec;
      const waterL = Math.round((cupsWater * P.cup_ml) / 1000);
      const elecL = Math.round((cupsElec * P.cup_ml) / 1000);
      const tables = Math.max(P.min_tables, ceil(runners / P.runners_per_table));
      const bins = Math.max(P.min_bins, ceil(cups / P.cups_per_bin));
      Object.assign(row, {
        cups,
        cupsWater,
        cupsElec,
        water_l: waterL,
        elec_l: elecL,
        bottles: ceil(waterL / P.bottle_l),
        ice_kg: ceil((waterL + elecL) * P.ice_kg_per_l),
        tables,
        tents: ceil(tables / P.tables_per_tent),
        bins,
        bags: bins * P.bags_per_bin,
        vol: Math.max(P.min_vol, ceil(runners / P.runners_per_vol)),
      });
    } else if (p.kind === "medical") {
      Object.assign(row, { tables: 1, tents: 1, vol: Math.max(2, p.needCount || 2) });
    }
    return row;
  });
  const water = rows.filter((r) => r.kind === "water");
  const sum = (k: keyof PlanRow) => water.reduce((s, r) => s + (Number(r[k]) || 0), 0);
  const totals = {
    waterPoints: water.length,
    cups: sum("cups"),
    cupsWater: sum("cupsWater"),
    cupsElec: sum("cupsElec"),
    water_l: sum("water_l"),
    elec_l: sum("elec_l"),
    bottles: sum("bottles"),
    ice_kg: sum("ice_kg"),
    tables: sum("tables"),
    tents: sum("tents"),
    bins: sum("bins"),
    bags: sum("bags"),
    vol: sum("vol"),
  };
  const event = {
    runners: totalRunners,
    longestKm: Math.round(longest * 100) / 100,
    waterPointsSuggested: longest ? Math.floor(longest / P.water_interval_km) : 0,
    medicalPointsSuggested: longest ? Math.max(1, Math.floor(longest / P.medical_interval_km)) + 1 : 0,
    ambulances: Math.max(P.min_ambulance, ceil(totalRunners / P.runners_per_ambulance)),
    medicBikes: longest ? ceil(longest / P.bike_per_km) : 0,
    toilets: ceil(totalRunners / P.runners_per_toilet),
    photographers: P.photographers_base + ceil((totalRunners / 1000) * P.photographers_per_1000),
  };
  // จุดน้ำที่ควรมีแต่ยังไม่มี (ตามระยะยาวสุด)
  const missingWaterKm: number[] = [];
  if (longest) {
    const have = water.map((r) => r.kmMark).filter((k): k is number => k != null);
    for (let k = P.water_interval_km; k < longest - 0.3; k += P.water_interval_km)
      if (!have.some((h) => Math.abs(h - k) < P.water_interval_km / 2)) missingWaterKm.push(Math.round(k * 10) / 10);
  }
  return { params: P, rows, totals, event, missingWaterKm };
}
