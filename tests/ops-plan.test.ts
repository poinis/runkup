import { beforeEach, describe, expect, it } from "vitest";
import { api, resetDb } from "./helpers";
import { bearer, createRace, registerRunner, setDistances } from "./fixtures";
import { computePlan, passes } from "../src/lib/ops-calc";

// เส้นตรงไปทางตะวันออก ~5.4 กม. ตามละติจูด 13.7
const LINE: [number, number][] = Array.from({ length: 11 }, (_, i) => [100.5 + i * 0.005, 13.7]);

type Row = { id: number; code: string; runnersThrough: number; cups?: number; water_l?: number; elec_l?: number; ice_kg?: number; vol?: number };
type Plan = { rows: Row[]; event: { runners: number; ambulances: number }; distances: { runners: number; runnersSource: string }[]; missingWaterKm: number[]; params: { cups_per_runner: number } };
type Del = { id: number; stationId: number; item: string; qtyPlan: number; qtySent: number | null; source: string; deliveredAt: string | null; deliveredBy: string | null; name: string };
type DelList = { deliveries: Del[]; summary: { total: number; done: number; stations: number; stationsDone: number } };

describe("ops-calc (pure)", () => {
  it("นับการผ่านจุด: ทางไปกลับผ่านจุดเดิม 2 ครั้ง", () => {
    const outBack = [...LINE, ...[...LINE].reverse().slice(1)];
    expect(passes(LINE, [100.52, 13.7], 0.12)).toHaveLength(1);
    expect(passes(outBack, [100.52, 13.7], 0.12)).toHaveLength(2);
    expect(passes(LINE, [100.52, 13.71], 0.12)).toHaveLength(0); // ห่าง ~1.1 กม.
  });
  it("จุดน้ำ: แก้ว = นักวิ่ง × 1.5 × 1.15, เกลือแร่เริ่ม กม.5", () => {
    const st = (id: number, km: number, lng: number) => ({ id, code: `W${id}`, name: "", kind: "water", team: "volunteer", kmMark: km, needCount: 1, lng, lat: 13.7 });
    const out = computePlan([{ id: 1, label: "5K", runners: 1000, runnersSource: "quota", coords: LINE }], [st(1, 2, 100.52), st(2, 5, 100.545)]);
    expect(out.rows[0]).toMatchObject({ runnersThrough: 1000, cups: 1725, cupsElec: 0, water_l: 259, vol: 14 });
    expect(out.rows[1].cupsElec).toBe(690);
    expect(out.event).toMatchObject({ runners: 1000, ambulances: 1, toilets: 9 });
  });
});

async function setup() {
  const t = (await registerRunner({ email: "org@example.com", handle: "organizer" })).body.data.token;
  const id = (await createRace(t)).body.data.event.id;
  await setDistances(t, id, [{ label: "5K", distanceM: 5000, price: 0, quota: 800 }]);
  await api("POST", `/api/v1/ops/events/${id}/enable`, undefined, bearer(t));
  const d = (await api<{ data: { distances: { id: number }[] } }>("GET", `/api/v1/ops/events/${id}`, undefined, bearer(t))).body.data.distances[0].id;
  await api("PUT", `/api/v1/ops/events/${id}/routes/${d}`, { coordinates: LINE }, bearer(t));
  const add = async (body: object) => (await api<{ data: { station: { id: number } } }>("POST", `/api/v1/ops/events/${id}/stations`, body, bearer(t))).body.data.station.id;
  const w1 = await add({ kind: "water", lng: 100.52, lat: 13.7, needCount: 1, distanceId: d });
  const m1 = await add({ kind: "medical", lng: 100.53, lat: 13.7, needCount: 1 });
  const ctl = (await registerRunner({ email: "c@example.com", handle: "ctl" })).body.data.token;
  await api("POST", `/api/v1/events/${id}/roles`, { handle: "ctl", role: "controller" }, bearer(t));
  return { id, t, ctl, w1, m1 };
}

describe("Ops Room — คำนวณ + ส่งของ", () => {
  beforeEach(resetDb);

  it("ใช้โควตาเมื่อยังไม่มีผู้สมัคร; แก้สูตรได้เฉพาะผู้จัด; ตั้งคนตามสูตร", async () => {
    const s = await setup();
    const plan = (await api<{ data: Plan }>("GET", `/api/v1/ops/events/${s.id}/plan`, undefined, bearer(s.ctl))).body.data;
    expect(plan.distances[0]).toMatchObject({ runners: 800, runnersSource: "quota" });
    const w = plan.rows.find((r) => r.id === s.w1)!;
    expect(w).toMatchObject({ runnersThrough: 800, cups: 1380, vol: 11 });

    expect((await api("PUT", `/api/v1/ops/events/${s.id}/plan`, { params: { cups_per_runner: 1 } }, bearer(s.ctl))).status).toBe(403);
    const after = await api<{ data: Plan }>("PUT", `/api/v1/ops/events/${s.id}/plan`, { params: { cups_per_runner: 1, nope: 5 } }, bearer(s.t));
    expect(after.body.data.params.cups_per_runner).toBe(1);
    expect(after.body.data.rows.find((r) => r.id === s.w1)!.cups).toBe(920);
    const reset = await api<{ data: Plan }>("PUT", `/api/v1/ops/events/${s.id}/plan`, { reset: true }, bearer(s.t));
    expect(reset.body.data.params.cups_per_runner).toBe(1.5);

    const ap = await api<{ data: { updated: number } }>("POST", `/api/v1/ops/events/${s.id}/plan/apply-need`, undefined, bearer(s.t));
    expect(ap.body.data.updated).toBe(2); // W 1→11, M 1→2
  });

  it("สร้างใบส่งของ → ผู้ควบคุมติ๊กส่งถึง → สร้างใหม่ไม่ทับที่ส่งแล้ว; เพิ่มเองคงไว้", async () => {
    const s = await setup();
    const gen = await api<{ data: DelList & { created: number } }>("POST", `/api/v1/ops/events/${s.id}/deliveries/generate`, undefined, bearer(s.t));
    expect(gen.status).toBe(200);
    const items = gen.body.data.deliveries.filter((d) => d.stationId === s.w1).map((d) => d.item);
    expect(items).toEqual(["water_l", "bottles", "ice_kg", "cups", "tables", "tents", "bins", "bags"]); // กม. < 5 ไม่มีเกลือแร่
    expect(gen.body.data.deliveries.filter((d) => d.stationId === s.m1).map((d) => d.item)).toEqual(["tables", "tents"]);

    const water = gen.body.data.deliveries.find((d) => d.stationId === s.w1 && d.item === "water_l")!;
    const mark = await api<{ data: { delivery: Del } }>("PATCH", `/api/v1/ops/events/${s.id}/deliveries/${water.id}`, { delivered: true, by: "รถคันที่ 1", qtySent: 200 }, bearer(s.ctl));
    expect(mark.body.data.delivery).toMatchObject({ deliveredBy: "รถคันที่ 1", qtySent: 200, name: "น้ำเปล่า" });
    expect(mark.body.data.delivery.deliveredAt).not.toBeNull();

    const man = await api<{ data: { delivery: Del } }>("POST", `/api/v1/ops/events/${s.id}/deliveries`, { stationId: s.m1, item: "เปลสนาม", qty: 2 }, bearer(s.t));
    expect(man.status).toBe(201);
    expect(man.body.data.delivery).toMatchObject({ item: "other:เปลสนาม", source: "manual", name: "เปลสนาม" });
    expect((await api("POST", `/api/v1/ops/events/${s.id}/deliveries`, { stationId: s.m1, item: "x", qty: 1 }, bearer(s.ctl))).status).toBe(403);

    // เปลี่ยนสูตรแล้วสร้างใหม่: ที่ส่งแล้วจำนวนเดิม, ที่ยังไม่ส่งอัปเดต, ที่เพิ่มเองยังอยู่
    await api("PUT", `/api/v1/ops/events/${s.id}/plan`, { params: { cups_per_runner: 3 } }, bearer(s.t));
    const again = (await api<{ data: DelList }>("POST", `/api/v1/ops/events/${s.id}/deliveries/generate`, undefined, bearer(s.t))).body.data;
    expect(again.deliveries.find((d) => d.id === water.id)!.qtyPlan).toBe(water.qtyPlan);
    expect(again.deliveries.find((d) => d.stationId === s.w1 && d.item === "cups")!.qtyPlan).toBe(2760);
    expect(again.deliveries.some((d) => d.item === "other:เปลสนาม")).toBe(true);
    expect(again.summary).toMatchObject({ done: 1, stations: 2, stationsDone: 0 });

    // ยกเลิกติ๊ก + ลบ (ผู้จัด)
    await api("PATCH", `/api/v1/ops/events/${s.id}/deliveries/${water.id}`, { delivered: false }, bearer(s.ctl));
    const list = (await api<{ data: DelList }>("GET", `/api/v1/ops/events/${s.id}/deliveries`, undefined, bearer(s.ctl))).body.data;
    expect(list.deliveries.find((d) => d.id === water.id)).toMatchObject({ deliveredAt: null, deliveredBy: null });
    expect((await api("DELETE", `/api/v1/ops/events/${s.id}/deliveries/${water.id}`, undefined, bearer(s.ctl))).status).toBe(403);
    expect((await api("DELETE", `/api/v1/ops/events/${s.id}/deliveries/${water.id}`, undefined, bearer(s.t))).status).toBe(200);
    const out = (await registerRunner({ email: "x@example.com", handle: "outsider" })).body.data.token;
    expect((await api("GET", `/api/v1/ops/events/${s.id}/deliveries`, undefined, bearer(out))).status).toBe(403);
  });
});
