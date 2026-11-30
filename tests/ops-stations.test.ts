import { beforeEach, describe, expect, it } from "vitest";
import { api, resetDb } from "./helpers";
import { bearer, createRace, registerRunner, setDistances } from "./fixtures";

type Station = { id: number; kind: string; team: string; code: string | null; name: string; lng: number; lat: number; kmMark: number | null; distanceId: number | null; needCount: number; openVolunteer: boolean; shiftStart: string | null };

// เส้นตรงขึ้นเหนือ ~11.1 กม. (0.1 องศาละติจูด) ที่ลองจิจูด 100.5
const NORTH: [number, number][] = Array.from({ length: 11 }, (_, i) => [100.5, 13.7 + i * 0.01] as [number, number]);

async function setup() {
  const org = await registerRunner({ email: "org@example.com", handle: "organizer" });
  const t = org.body.data.token;
  const created = await createRace(t);
  const id = created.body.data.event.id;
  await setDistances(t, id, [{ label: "10K", distanceM: 10000, price: 0, quota: 300 }]);
  await api("POST", `/api/v1/ops/events/${id}/enable`, undefined, bearer(t));
  const ov = await api<{ data: { distances: { id: number }[] } }>("GET", `/api/v1/ops/events/${id}`, undefined, bearer(t));
  const d = ov.body.data.distances[0].id;
  await api("PUT", `/api/v1/ops/events/${id}/routes/${d}`, { coordinates: NORTH }, bearer(t));
  return { id, t, d };
}
const post = (s: { id: number; t: string }, body: object) => api<{ data: { station: Station }; error?: { code: string } }>("POST", `/api/v1/ops/events/${s.id}/stations`, body, bearer(s.t));

describe("Ops Room — Station", () => {
  beforeEach(resetDb);

  it("ปักจุด: รหัสอัตโนมัติตามประเภท, ฝ่ายตั้งต้น, km จากเส้นทาง, ห่างเส้นเกิน 150 ม. = ไม่มี km", async () => {
    const s = await setup();
    const w1 = await post(s, { kind: "water", lng: 100.5005, lat: 13.72, distanceId: s.d });
    expect(w1.status).toBe(201);
    expect(w1.body.data.station).toMatchObject({ code: "W1", team: "volunteer", needCount: 3, openVolunteer: true });
    expect(w1.body.data.station.kmMark).toBeCloseTo(2.22, 1);
    expect(w1.body.data.station.name).toContain("จุดน้ำ กม.");

    const w2 = await post(s, { kind: "water", lng: 100.5, lat: 13.75, distanceId: s.d });
    expect(w2.body.data.station.code).toBe("W2");
    const m1 = await post(s, { kind: "medical", lng: 100.5, lat: 13.79, distanceId: s.d });
    expect(m1.body.data.station).toMatchObject({ code: "M1", team: "medical", needCount: 1 });

    // ตำรวจ: ไม่มีรหัสอัตโนมัติ กรอกเอง 3 หลัก
    const pol = await post(s, { kind: "traffic", lng: 100.51, lat: 13.73, distanceId: s.d, code: "626" });
    expect(pol.body.data.station).toMatchObject({ code: "626", team: "police" });
    const auto = await post(s, { kind: "patrol", lng: 100.5, lat: 13.71 });
    expect(auto.body.data.station.code).toBeNull();

    // ไกลเส้น ~1 กม. → ไม่มี km
    const far = await post(s, { kind: "other", lng: 100.51, lat: 13.76, distanceId: s.d });
    expect(far.body.data.station.kmMark).toBeNull();

    // รหัสซ้ำ = 409
    const dup = await post(s, { kind: "traffic", lng: 100.5, lat: 13.7, code: "626" });
    expect(dup.status).toBe(409);
    expect(dup.body.error!.code).toBe("code_taken");

    const list = await api<{ data: { stations: Station[] } }>("GET", `/api/v1/ops/events/${s.id}/stations`, undefined, bearer(s.t));
    expect(list.body.data.stations.map((x) => x.code)).toEqual(["W1", "W2", "M1", "626", null, "X1"]);
  });

  it("แก้/ย้ายจุด: ย้ายแล้ว km คำนวณใหม่, เปลี่ยนรหัสชนกัน = 409, ลบได้; ผู้ควบคุมดูได้แต่แก้ไม่ได้", async () => {
    const s = await setup();
    const w = (await post(s, { kind: "water", lng: 100.5, lat: 13.72, distanceId: s.d })).body.data.station;
    await post(s, { kind: "water", lng: 100.5, lat: 13.74, distanceId: s.d });

    const moved = await api<{ data: { station: Station } }>("PATCH", `/api/v1/ops/events/${s.id}/stations/${w.id}`, { lng: 100.5, lat: 13.76 }, bearer(s.t));
    expect(moved.body.data.station.kmMark).toBeCloseTo(6.67, 1);
    const edit = await api<{ data: { station: Station } }>("PATCH", `/api/v1/ops/events/${s.id}/stations/${w.id}`, { name: "จุดน้ำหน้าวัด", needCount: 5, shiftStart: "04:30" }, bearer(s.t));
    expect(edit.body.data.station).toMatchObject({ name: "จุดน้ำหน้าวัด", needCount: 5, shiftStart: "04:30" });
    expect((await api("PATCH", `/api/v1/ops/events/${s.id}/stations/${w.id}`, { code: "W2" }, bearer(s.t))).status).toBe(409);
    expect((await api("PATCH", `/api/v1/ops/events/${s.id}/stations/${w.id}`, { shiftStart: "25:00" }, bearer(s.t))).status).toBe(400);

    const ctl = (await registerRunner({ email: "c@example.com", handle: "ctl" })).body.data.token;
    await api("POST", `/api/v1/events/${s.id}/roles`, { handle: "ctl", role: "controller" }, bearer(s.t));
    expect((await api("GET", `/api/v1/ops/events/${s.id}/stations`, undefined, bearer(ctl))).status).toBe(200);
    expect((await api("POST", `/api/v1/ops/events/${s.id}/stations`, { kind: "water", lng: 100.5, lat: 13.7 }, bearer(ctl))).status).toBe(403);
    expect((await api("PATCH", `/api/v1/ops/events/${s.id}/stations/${w.id}`, { name: "x" }, bearer(ctl))).status).toBe(403);

    expect((await api("DELETE", `/api/v1/ops/events/${s.id}/stations/${w.id}`, undefined, bearer(s.t))).status).toBe(200);
    expect((await api("DELETE", `/api/v1/ops/events/${s.id}/stations/${w.id}`, undefined, bearer(s.t))).status).toBe(404);
  });

  it("จุดน้ำทุก 2 กม.: สร้างตามเส้น ไม่ซ้ำจุดเดิมที่ใกล้กว่า 150 ม.; ยังไม่มีเส้น = 400", async () => {
    const s = await setup();
    await post(s, { kind: "water", lng: 100.5, lat: 13.7 + 0.04 / 1.11, distanceId: s.d }); // ~กม. 4 มีอยู่แล้ว
    const r = await api<{ data: { created: Station[]; skipped: number } }>("POST", `/api/v1/ops/events/${s.id}/stations/water`, { distanceId: s.d, stepKm: 2 }, bearer(s.t));
    expect(r.status).toBe(201);
    expect(r.body.data.created.map((x) => x.kmMark)).toEqual([2, 6, 8, 10]);
    expect(r.body.data.skipped).toBe(1);
    expect(r.body.data.created.every((x) => x.kind === "water" && x.distanceId === s.d)).toBe(true);
    const again = await api<{ data: { created: Station[]; skipped: number } }>("POST", `/api/v1/ops/events/${s.id}/stations/water`, { distanceId: s.d, stepKm: 2 }, bearer(s.t));
    expect(again.body.data.created).toHaveLength(0);

    await api("DELETE", `/api/v1/ops/events/${s.id}/routes/${s.d}`, undefined, bearer(s.t));
    const noRoute = await api<{ error: { code: string } }>("POST", `/api/v1/ops/events/${s.id}/stations/water`, { distanceId: s.d, stepKm: 2 }, bearer(s.t));
    expect(noRoute.status).toBe(400);
    expect(noRoute.body.error.code).toBe("no_route");
  });
});
