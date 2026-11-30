import "dotenv/config";
import { eq, like, sql } from "drizzle-orm";
import { db, schema } from "../src/db";
import { approveEvent } from "../src/services/admin";
import { createEvent, publishEvent, updateEvent, type CreateEventInput, type EventRow } from "../src/services/events";
import { replaceAddons, replaceDistances, type DistanceInput } from "../src/services/race";
import { setRoute, type LngLat } from "../src/services/routes";
import { segKm } from "../src/lib/ops-geo";
import { setShirts } from "../src/services/shirts";

// ตัวอย่างงานวิ่ง 3 แบบ × 3 งาน (แข่ง / นัดวิ่ง / Virtual) สำหรับเดโม — ชื่อลงท้าย "(ตัวอย่าง)"
// รันซ้ำได้: ลบงานตัวอย่างเดิมก่อน · ใช้: npx tsx scripts/seed-samples.ts [handle]
const TAG = "(ตัวอย่าง)";
const bkk = (s: string) => new Date(`${s}+07:00`);
const now = new Date();

type Sample = CreateEventInput & {
  route?: LngLat[];
  laps?: number;
  distances?: DistanceInput[];
  addons?: { name: string; price: number }[];
  shirts?: boolean;
};

// เส้นทางวนจากจุดหัก (ปิดวงกลับจุดเริ่ม)
const loop = (pts: LngLat[]): LngLat[] => [...pts, pts[0]];
const lenM = (c: LngLat[]) => c.reduce((s, p, i) => (i ? s + segKm(c[i - 1], p) * 1000 : 0), 0);
// ขยาย/ย่อรูปเส้นทางรอบจุดปล่อยตัว ให้ความยาวต่อรอบ = ระยะงาน ÷ จำนวนรอบ (ตัวเลขบนการ์ดจะตรงกับระยะงาน)
function fit(c: LngLat[], targetM: number): LngLat[] {
  for (let i = 0; i < 6; i++) {
    const k = targetM / lenM(c);
    const [x0, y0] = c[0];
    c = c.map(([x, y]) => [x0 + (x - x0) * k, y0 + (y - y0) * k] as LngLat);
  }
  return c.map(([x, y]) => [Math.round(x * 1e6) / 1e6, Math.round(y * 1e6) / 1e6] as LngLat);
}

const SAMPLES: Sample[] = [
  // ---------- งานแข่ง ----------
  {
    type: "race",
    title: `บางแสน ซันไรส์ ฮาล์ฟมาราธอน 2027 ${TAG}`,
    description:
      "วิ่งรับแสงแรกริมหาดบางแสน ผ่านแหลมแท่น เขาสามมุก และอ่างศิลา\n\n• ปล่อยตัวฮาล์ฟ 04:30 · มินิ 05:00 · ฟันรัน 05:30\n• จุดน้ำทุก 2 กม. มีเกลือแร่ตั้งแต่ กม. 5\n• เหรียญที่ระลึกทุกระยะ เสื้อวิ่งผ้า Dri-fit\n• รับเสื้อและบิบ 15–16 ม.ค. ที่ลานหน้ามหาวิทยาลัยบูรพา",
    startsAt: bkk("2027-01-17T04:30:00"),
    locationName: "ลานหาดบางแสน (หน้าศาลาพักร้อน)",
    lat: 13.2858,
    lng: 100.9152,
    province: "ชลบุรี",
    distanceM: 21100,
    registrationOpensAt: now,
    registrationClosesAt: bkk("2027-01-05T23:59:00"),
    route: loop([
      [100.9152, 13.2858],
      [100.9135, 13.2985],
      [100.9118, 13.3125],
      [100.9165, 13.3218],
      [100.9235, 13.3095],
      [100.9248, 13.2925],
      [100.9205, 13.2802],
    ]),
    laps: 2,
    distances: [
      { label: "21.1K", distanceM: 21100, price: 1200, quota: 1500, bibPrefix: "H", bibStart: 1 },
      { label: "10K", distanceM: 10000, price: 800, quota: 2000, bibPrefix: "M", bibStart: 1 },
      { label: "5K", distanceM: 5000, price: 500, quota: 1000, bibPrefix: "F", bibStart: 1 },
    ],
    addons: [
      { name: "ส่งเสื้อและบิบทางไปรษณีย์", price: 80 },
      { name: "เสื้อตัวที่สอง", price: 350 },
    ],
    shirts: true,
  },
  {
    type: "race",
    title: `ดอยสุเทพ เทรล 2027 ${TAG}`,
    description:
      "เทรลป่าดิบเขาผ่านวัดพระธาตุดอยสุเทพและน้ำตกมณฑาธาร ขึ้นลงรวม 1,200 ม. (25K)\n\n• cut-off 25K ที่ 7 ชม. · 12K ที่ 4 ชม.\n• ต้องพกน้ำ 1 ลิตร นกหวีด และผ้าห่มฟอยล์\n• รถรับส่งจากประตูท่าแพ 04:30",
    startsAt: bkk("2027-02-07T06:00:00"),
    locationName: "ลานจอดรถ สวนรุกขชาติห้วยแก้ว",
    lat: 18.8069,
    lng: 98.9431,
    province: "เชียงใหม่",
    distanceM: 25000,
    registrationOpensAt: now,
    registrationClosesAt: bkk("2027-01-25T23:59:00"),
    route: loop([
      [98.9431, 18.8069],
      [98.9365, 18.8072],
      [98.9298, 18.8061],
      [98.9255, 18.8047],
      [98.9218, 18.8051],
      [98.9268, 18.8098],
      [98.9352, 18.8115],
    ]),
    laps: 1,
    distances: [
      { label: "25K", distanceM: 25000, price: 1500, quota: 600, bibPrefix: "T", bibStart: 1 },
      { label: "12K", distanceM: 12000, price: 1000, quota: 800, bibPrefix: "S", bibStart: 1 },
    ],
    addons: [{ name: "บุฟเฟต์หลังเข้าเส้นชัย", price: 250 }],
    shirts: true,
  },
  {
    type: "race",
    title: `ลุมพินี ไนท์รัน 2026 ${TAG}`,
    description: "วิ่งกลางคืนรอบสวนลุมพินีใต้ไฟถนนกลางเมือง ก่อนสิ้นปี\n\n• 10K = 4 รอบ · 5K = 2 รอบ\n• ห้ามจักรยานในเส้นทาง\n• มีที่ฝากกระเป๋าหน้าประตู 4",
    startsAt: bkk("2026-12-19T18:30:00"),
    locationName: "สวนลุมพินี ประตู 4 (ฝั่งถนนพระราม 4)",
    lat: 13.7303,
    lng: 100.5416,
    province: "กรุงเทพมหานคร",
    distanceM: 10000,
    registrationOpensAt: now,
    registrationClosesAt: bkk("2026-12-15T23:59:00"),
    route: loop([
      [100.5416, 13.7303],
      [100.5468, 13.7297],
      [100.5476, 13.7348],
      [100.5432, 13.7378],
      [100.5389, 13.7352],
    ]),
    laps: 4,
    distances: [
      { label: "10K", distanceM: 10000, price: 650, quota: 1200, bibPrefix: "N", bibStart: 1 },
      { label: "5K", distanceM: 5000, price: 450, quota: 800, bibPrefix: "L", bibStart: 1 },
    ],
    shirts: true,
  },

  // ---------- นัดวิ่ง ----------
  {
    type: "meetup",
    title: `นัดวิ่งเช้าสวนเบญจกิติ 10K ชิลๆ ${TAG}`,
    description: "วิ่งเพซ 6:30–7:00 คุยกันได้ ไม่ทิ้งใคร จบแล้วกินกาแฟหน้าสวนด้วยกัน\nเจอกันที่ลานหน้าพิพิธภัณฑ์ 5:50",
    startsAt: bkk("2026-11-28T06:00:00"),
    locationName: "สวนเบญจกิติ ลานหน้าพิพิธภัณฑ์",
    lat: 13.7297,
    lng: 100.5594,
    province: "กรุงเทพมหานคร",
    distanceM: 10000,
    registrationOpensAt: now,
    registrationClosesAt: bkk("2026-11-28T05:30:00"),
    route: loop([
      [100.5594, 13.7297],
      [100.5618, 13.7271],
      [100.5653, 13.7282],
      [100.5641, 13.7318],
      [100.5602, 13.7326],
    ]),
    laps: 5,
  },
  {
    type: "meetup",
    title: `ลองรัน 16K สะพานพระราม 8 – สนามหลวง ${TAG}`,
    description: "ลองรันวันอาทิตย์สำหรับคนซ้อมฮาล์ฟ/ฟูล เพซ 6:00 ข้ามสะพานพระราม 8 ไปสนามหลวงแล้ววนกลับ\nมีจุดแวะน้ำที่ร้านสะดวกซื้อ กม. 8 พกเงินมาด้วย",
    startsAt: bkk("2026-11-29T05:30:00"),
    locationName: "สวนสาธารณะเฉลิมพระเกียรติ 6 รอบพระชนมพรรษา (ใต้สะพานพระราม 8)",
    lat: 13.7699,
    lng: 100.4997,
    province: "กรุงเทพมหานคร",
    distanceM: 16000,
    registrationOpensAt: now,
    registrationClosesAt: bkk("2026-11-29T05:00:00"),
    route: loop([
      [100.4997, 13.7699],
      [100.4965, 13.7647],
      [100.4932, 13.7568],
      [100.4921, 13.7532],
      [100.4952, 13.7505],
      [100.4985, 13.7551],
      [100.5012, 13.7628],
    ]),
    laps: 2,
  },
  {
    type: "meetup",
    title: `อินเทอร์วัล 8×400 สนามจุฬาฯ ${TAG}`,
    description: "คืนวันพุธซ้อมความเร็ว วอร์มอัพ 2 กม. → 400 ม. × 8 พัก 200 ม. → คูลดาวน์\nแบ่งกลุ่มตามเพซ 5K ใส่รองเท้าที่ใช้บนลู่ได้",
    startsAt: bkk("2026-12-02T18:30:00"),
    locationName: "สนามกีฬาจุฬาลงกรณ์มหาวิทยาลัย (ลู่วิ่ง)",
    lat: 13.7379,
    lng: 100.5266,
    province: "กรุงเทพมหานคร",
    distanceM: 8000,
    registrationOpensAt: now,
    registrationClosesAt: bkk("2026-12-02T17:00:00"),
  },

  // ---------- Virtual Run ----------
  {
    type: "virtual",
    title: `วิ่งสะสม 100K เดือนธันวา ${TAG}`,
    description: "สะสมระยะทั้งเดือนธันวาคมให้ครบ 100 กม. วิ่งที่ไหนก็ได้ ส่งผลจากแอปหรือนาฬิกาได้หลายครั้ง",
    startsAt: bkk("2026-12-01T00:00:00"),
    endsAt: bkk("2026-12-31T23:59:00"),
    locationName: "วิ่งที่ไหนก็ได้",
    province: "ทั่วประเทศ",
    distanceM: 100000,
    registrationOpensAt: now,
    registrationClosesAt: bkk("2026-12-25T23:59:00"),
    virtualTargetM: 100000,
    virtualCumulative: true,
  },
  {
    type: "virtual",
    title: `Virtual ฮาล์ฟมาราธอน ต้อนรับปีใหม่ ${TAG}`,
    description: "วิ่ง 21.1 กม. ให้จบในครั้งเดียว ระหว่าง 1–15 มกราคม ส่งภาพหน้าจอผลวิ่งเพื่อรับเหรียญดิจิทัล",
    startsAt: bkk("2027-01-01T00:00:00"),
    endsAt: bkk("2027-01-15T23:59:00"),
    locationName: "วิ่งที่ไหนก็ได้",
    province: "ทั่วประเทศ",
    distanceM: 21100,
    registrationOpensAt: now,
    registrationClosesAt: bkk("2027-01-10T23:59:00"),
    virtualTargetM: 21100,
    virtualCumulative: false,
  },
  {
    type: "virtual",
    title: `วิ่ง 5K เพื่อน้องหมาแมวจร ${TAG}`,
    description: "วิ่ง 5 กม. ครั้งเดียว ชวนเพื่อนมาวิ่งด้วยกัน (งานตัวอย่าง ไม่มีการรับบริจาคจริง)",
    startsAt: bkk("2026-12-05T00:00:00"),
    endsAt: bkk("2026-12-20T23:59:00"),
    locationName: "วิ่งที่ไหนก็ได้",
    province: "ทั่วประเทศ",
    distanceM: 5000,
    registrationOpensAt: now,
    registrationClosesAt: bkk("2026-12-18T23:59:00"),
    virtualTargetM: 5000,
    virtualCumulative: false,
  },
];

async function main() {
  const handle = process.argv[2];
  const [owner] = handle
    ? await db.select().from(schema.runners).where(sql`lower(${schema.runners.handle}) = ${handle.toLowerCase()}`).limit(1)
    : await db.select().from(schema.runners).where(eq(schema.runners.isAdmin, true)).orderBy(schema.runners.id).limit(1);
  if (!owner?.isAdmin) throw new Error("ต้องมีบัญชีผู้จัดที่เป็น Admin (ใช้อนุมัติงานเก็บเงิน)");

  const old = await db.delete(schema.events).where(like(schema.events.title, `%${TAG}`)).returning({ id: schema.events.id });
  if (old.length) console.log(`ลบตัวอย่างเดิม ${old.length} งาน`);

  for (const s of SAMPLES) {
    const { route, laps, distances, addons, shirts, ...input } = s;
    let e: EventRow = await createEvent(owner, input);
    if (route) await setRoute(e, { coords: fit(route, input.distanceM! / (laps ?? 1)), laps: laps ?? 1, source: "draw", name: e.title });
    if (s.type === "race") {
      await replaceDistances(e, distances!);
      if (addons) await replaceAddons(e, addons);
      e = await updateEvent(e.id, { orgName: "RunKup ตัวอย่าง", bankName: "กสิกรไทย", bankAccount: "000-0-00000-0", bankAccountName: "บัญชีตัวอย่าง (ห้ามโอน)", contactPhone: "02-000-0000" } as never);
      if (shirts) await setShirts(e, { mode: "limited", sizes: ["XS", "S", "M", "L", "XL", "2XL"].map((label) => ({ label, stock: 200 })) });
      [e] = await db.select().from(schema.events).where(eq(schema.events.id, e.id));
    }
    e = await publishEvent(e);
    if (e.status === "pending_approval") e = await approveEvent(owner, e, "งานตัวอย่างสำหรับเดโม");
    console.log(`${e.type.padEnd(7)} ${e.status.padEnd(10)} /e/${e.slug}  ${e.title}`);
  }
  process.exit(0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
