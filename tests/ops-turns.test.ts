import { beforeEach, describe, expect, it } from "vitest";
import { api, resetDb } from "./helpers";
import { bearer, createRace, registerRunner, setDistances } from "./fixtures";
import { analyzeRoute, samplePath, turnLabel, waysFromOverpass, type RoadWay } from "../src/lib/ops-turns";

// รูปตัว L กลับหัว: ไปเหนือ 1.1 กม. → เลี้ยวขวาไปตะวันออก 1.1 กม. → เลี้ยวขวาลงใต้ 1.1 กม.
const N: [number, number] = [100.5, 13.7];
const P1: [number, number] = [100.5, 13.71];
const P2: [number, number] = [100.51, 13.71];
const P3: [number, number] = [100.51, 13.7];
const dense = (a: [number, number], b: [number, number], n = 10) => Array.from({ length: n }, (_, i) => [a[0] + ((b[0] - a[0]) * i) / n, a[1] + ((b[1] - a[1]) * i) / n] as [number, number]);
const ROUTE = [...dense(N, P1), ...dense(P1, P2), ...dense(P2, P3), P3];
const WAYS: RoadWay[] = [
  { name: "ถนนพญาไท", coords: [N, P1] },
  { name: "ถนนพระราม 1", coords: [P1, P2] },
  { name: "ถนนอังรีดูนังต์", coords: [P2, P3] },
];

describe("ops-turns (pure)", () => {
  it("หาทางเลี้ยว + ชื่อถนนก่อน/หลังแยก", () => {
    const g = analyzeRoute(ROUTE, WAYS)!;
    expect(g.start).toMatchObject({ compass: "เหนือ", road: "ถนนพญาไท" });
    expect(g.turns.map((t) => [t.dir, t.from, t.to])).toEqual([
      ["R", "ถนนพญาไท", "ถนนพระราม 1"],
      ["R", "ถนนพระราม 1", "ถนนอังรีดูนังต์"],
    ]);
    expect(turnLabel(g.turns[0])).toBe("เลี้ยวขวาเข้า ถนนพระราม 1");
    expect(g.turns[0].km).toBeCloseTo(1.11, 1);
    expect(g.turns[0].roads.slice(0, 2).sort()).toEqual(["ถนนพญาไท", "ถนนพระราม 1"].sort());
    expect(g.named).toBe(true);
  });
  it("ไม่มีชื่อถนนก็ยังหาทางเลี้ยวได้; ไปกลับ = กลับตัว; เส้นตรงไม่มีทางเลี้ยว", () => {
    const g = analyzeRoute(ROUTE)!;
    expect(g.turns.map((t) => t.dir)).toEqual(["R", "R"]);
    expect(turnLabel(g.turns[0])).toBe("เลี้ยวขวา");
    expect(g.named).toBe(false);
    const outBack = [...dense(N, P1), ...dense(P1, N), N];
    expect(analyzeRoute(outBack)!.turns.map((t) => t.text)).toEqual(["กลับตัว"]);
    expect(analyzeRoute(dense(N, P1))!.turns).toEqual([]);
    // ซิกแซกเล็ก ๆ ภายใน 40 ม. ไม่นับเป็นทางเลี้ยว (มองช่วง ±40 ม.)
    const wiggle = [...dense(N, P1, 40)].map((p, i) => (i % 2 ? [p[0] + 0.00002, p[1]] : p) as [number, number]);
    expect(analyzeRoute(wiggle)!.turns).toEqual([]);
  });
  it("แปลงผล Overpass: ใช้ชื่อไทยก่อน ข้ามทางไม่มีชื่อ; สุ่มจุดเส้นทาง", () => {
    const w = waysFromOverpass({ elements: [{ type: "way", tags: { name: "Rama I Road", "name:th": "ถนนพระรามที่ 1" }, geometry: [{ lat: 13.71, lon: 100.5 }, { lat: 13.71, lon: 100.51 }] }, { type: "way", tags: {}, geometry: [] }, { type: "node" }] });
    expect(w).toEqual([{ name: "ถนนพระรามที่ 1", coords: [[100.5, 13.71], [100.51, 13.71]] }]);
    expect(samplePath(ROUTE, 0.5).length).toBeLessThan(ROUTE.length);
    expect(samplePath(ROUTE, 0.5).at(-1)).toEqual(P3);
  });
});

describe("Ops Room — คำบรรยายเส้นทาง", () => {
  beforeEach(resetDb);

  it("ดึงชื่อถนน (ผู้จัด) → คำบรรยายในหน้านำเสนอและลิงก์สาธารณะ", async () => {
    const t = (await registerRunner({ email: "org@example.com", handle: "organizer" })).body.data.token;
    const id = (await createRace(t)).body.data.event.id;
    await setDistances(t, id, [{ label: "10K", distanceM: 10000, price: 0, quota: 100 }]);
    await api("POST", `/api/v1/ops/events/${id}/enable`, undefined, bearer(t));
    const d = (await api<{ data: { distances: { id: number }[] } }>("GET", `/api/v1/ops/events/${id}`, undefined, bearer(t))).body.data.distances[0].id;
    // เส้นทางแบบจุดยอดน้อย (โหมดทดสอบตั้งชื่อถนนตามช่วงระหว่างจุดยอด)
    await api("PUT", `/api/v1/ops/events/${id}/routes/${d}`, { coordinates: [N, P1, P2, P3] }, bearer(t));

    const ctl = (await registerRunner({ email: "c@example.com", handle: "ctl" })).body.data.token;
    await api("POST", `/api/v1/events/${id}/roles`, { handle: "ctl", role: "controller" }, bearer(t));
    expect((await api("POST", `/api/v1/ops/events/${id}/routes/${d}/roads`, undefined, bearer(ctl))).status).toBe(403);

    type G = { guide: { named: boolean; turns: { dir: string; from: string | null; to: string | null }[] }; roadsAt: string | null };
    const r = await api<{ data: G }>("POST", `/api/v1/ops/events/${id}/routes/${d}/roads`, undefined, bearer(t));
    expect(r.status).toBe(200);
    expect(r.body.data.roadsAt).not.toBeNull();
    expect(r.body.data.guide.turns.map((x) => [x.dir, x.to])).toEqual([
      ["R", "ถนนทดสอบ 2"],
      ["R", "ถนนทดสอบ 3"],
    ]);
    expect((await api<{ data: G }>("GET", `/api/v1/ops/events/${id}/routes/${d}/roads`, undefined, bearer(ctl))).body.data.guide.named).toBe(true);

    const pres = await api<{ data: { distances: { guide: G["guide"] }[] } }>("GET", `/api/v1/ops/events/${id}/present`, undefined, bearer(t));
    expect(pres.body.data.distances[0].guide.turns).toHaveLength(2);
    const token = (await api<{ data: { token: string } }>("POST", `/api/v1/ops/events/${id}/public-link`, { enable: true }, bearer(t))).body.data.token;
    const pub = await api<{ data: { distances: { guide: G["guide"] }[] } }>("GET", `/api/v1/ops/public/${token}`);
    expect(pub.body.data.distances[0].guide.turns[1].to).toBe("ถนนทดสอบ 3");
    expect(JSON.stringify(pub.body.data)).not.toContain("roadWays");
  });
});
