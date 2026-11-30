import { beforeEach, describe, expect, it } from "vitest";
import { api, baseUrl, resetDb } from "./helpers";
import { bearer, createRace, registerRunner, setDistances } from "./fixtures";

type Payload = {
  public: boolean;
  event: { title: string; schedule: string | null };
  distances: { id: number; label: string; coords: number[][] }[];
  stations: { code: string; kind: string; note: string | null; needCount: number | null; people: { name: string }[] }[];
};
const LINE = [
  [100.5, 13.7],
  [100.51, 13.705],
  [100.52, 13.71],
];

async function setup() {
  const org = await registerRunner({ email: "org@example.com", handle: "organizer" });
  const t = org.body.data.token;
  const id = (await createRace(t)).body.data.event.id;
  await setDistances(t, id, [{ label: "10K", distanceM: 10000, price: 0, quota: 300 }]);
  await api("POST", `/api/v1/ops/events/${id}/enable`, undefined, bearer(t));
  const ov = await api<{ data: { distances: { id: number }[] } }>("GET", `/api/v1/ops/events/${id}`, undefined, bearer(t));
  await api("PUT", `/api/v1/ops/events/${id}/routes/${ov.body.data.distances[0].id}`, { coordinates: LINE }, bearer(t));
  const wr = await api<{ data: { station: { id: number } } }>("POST", `/api/v1/ops/events/${id}/stations`, { kind: "water", lng: 100.51, lat: 13.705, needCount: 2, note: "โต๊ะซ้ายทาง" }, bearer(t));
  const w = wr.body.data.station.id;
  await api("POST", `/api/v1/ops/events/${id}/stations`, { kind: "traffic", lng: 100.52, lat: 13.71, needCount: 1 }, bearer(t));
  await api("POST", `/api/v1/ops/events/${id}/crew`, { name: "สมชาย ใจดี", team: "volunteer", stationId: w }, bearer(t));
  await api("PUT", `/api/v1/ops/events/${id}/settings`, { schedule: "04:30 ทีมงานถึงจุด" }, bearer(t));
  return { id, t };
}

describe("Ops Room — นำเสนอ + ลิงก์สาธารณะ", () => {
  beforeEach(resetDb);

  it("ผู้จัด/ผู้ควบคุมเห็นข้อมูลเต็ม; คนนอกดูไม่ได้", async () => {
    const s = await setup();
    const full = await api<{ data: Payload }>("GET", `/api/v1/ops/events/${s.id}/present`, undefined, bearer(s.t));
    expect(full.status).toBe(200);
    const d = full.body.data;
    expect(d.public).toBe(false);
    expect(d.distances[0].coords).toHaveLength(3);
    expect(d.stations.map((x) => x.kind)).toEqual(["water", "traffic"]);
    expect(d.stations[0]).toMatchObject({ note: "โต๊ะซ้ายทาง", needCount: 2, people: [{ name: "สมชาย ใจดี" }] });
    expect(d.event.schedule).toContain("04:30");

    const ctl = (await registerRunner({ email: "c@example.com", handle: "ctl" })).body.data.token;
    await api("POST", `/api/v1/events/${s.id}/roles`, { handle: "ctl", role: "controller" }, bearer(s.t));
    expect((await api("GET", `/api/v1/ops/events/${s.id}/present`, undefined, bearer(ctl))).status).toBe(200);
    const out = (await registerRunner({ email: "x@example.com", handle: "outsider" })).body.data.token;
    expect((await api("GET", `/api/v1/ops/events/${s.id}/present`, undefined, bearer(out))).status).toBe(403);
    expect((await api("POST", `/api/v1/ops/events/${s.id}/public-link`, { enable: true }, bearer(out))).status).toBe(403);
  });

  it("ลิงก์สาธารณะ: ตัดชื่อ/หมายเหตุ/จุดภายใน · ปิดแล้วใช้ไม่ได้ · เปิดใหม่ได้ลิงก์ใหม่", async () => {
    const s = await setup();
    const on = await api<{ data: { token: string; url: string } }>("POST", `/api/v1/ops/events/${s.id}/public-link`, { enable: true }, bearer(s.t));
    expect(on.status).toBe(200);
    const token = on.body.data.token;
    expect(on.body.data.url).toMatch(new RegExp(`/ops/p/${token}$`));
    // เปิดซ้ำ = ลิงก์เดิม
    expect((await api<{ data: { token: string } }>("POST", `/api/v1/ops/events/${s.id}/public-link`, { enable: true }, bearer(s.t))).body.data.token).toBe(token);

    const pub = await api<{ data: Payload }>("GET", `/api/v1/ops/public/${token}`);
    expect(pub.status).toBe(200);
    const p = pub.body.data;
    expect(p.public).toBe(true);
    expect(p.stations.map((x) => x.kind)).toEqual(["water"]);
    expect(p.stations[0]).toMatchObject({ note: null, needCount: null, people: [] });
    expect(p.event.schedule).toBeNull();
    expect(JSON.stringify(p)).not.toContain("สมชาย");

    const page = await fetch(`${baseUrl()}/ops/p/${token}`);
    expect(page.status).toBe(200);

    await api("POST", `/api/v1/ops/events/${s.id}/public-link`, { enable: false }, bearer(s.t));
    expect((await api("GET", `/api/v1/ops/public/${token}`)).status).toBe(404);
    expect((await fetch(`${baseUrl()}/ops/p/${token}`)).status).toBe(404);
    const again = await api<{ data: { token: string } }>("POST", `/api/v1/ops/events/${s.id}/public-link`, { enable: true }, bearer(s.t));
    expect(again.body.data.token).not.toBe(token);
    expect((await api("GET", "/api/v1/ops/public/not-a-real-token")).status).toBe(404);
  });
});

describe("ฝัง iframe", () => {
  it("ลิงก์สาธารณะฝังได้ หน้าอื่นกันไว้", async () => {
    expect((await fetch(`${baseUrl()}/ops/p/abcdefghij`)).headers.get("x-frame-options")).toBeNull();
    expect((await fetch(`${baseUrl()}/`)).headers.get("x-frame-options")).toBe("SAMEORIGIN");
  });
});
