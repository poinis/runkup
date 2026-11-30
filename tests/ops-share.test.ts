import { beforeEach, describe, expect, it } from "vitest";
import { api, baseUrl, resetDb } from "./helpers";
import { bearer, createRace, registerRunner } from "./fixtures";

type Link = { id: number; url: string; pages: string[]; teams: string[] | null };
type Status = { stations: { code: string; team: string; people: { name: string; phone: string | null }[] }[]; unassigned: unknown[]; totals: { stations: number } };

async function setup() {
  const t = (await registerRunner({ email: "org@example.com", handle: "organizer" })).body.data.token;
  const id = (await createRace(t)).body.data.event.id;
  await api("POST", `/api/v1/ops/events/${id}/enable`, undefined, bearer(t));
  const add = async (body: object) => (await api<{ data: { station: { id: number } } }>("POST", `/api/v1/ops/events/${id}/stations`, body, bearer(t))).body.data.station.id;
  const w1 = await add({ kind: "water", lng: 100.5, lat: 13.7 }); // ฝ่ายอาสา
  const p1 = await add({ kind: "traffic", lng: 100.51, lat: 13.7 }); // ฝ่ายตำรวจ
  await api("POST", `/api/v1/ops/events/${id}/crew`, { name: "เอ", phone: "0811111111", team: "volunteer", stationId: w1 }, bearer(t));
  await api("POST", `/api/v1/ops/events/${id}/crew`, { name: "ตำรวจบี", phone: "0822222222", team: "police", stationId: p1 }, bearer(t));
  await api("POST", `/api/v1/ops/events/${id}/crew`, { name: "ยังไม่ลงจุด", team: "volunteer" }, bearer(t));
  const dW = (await api<{ data: { delivery: { id: number } } }>("POST", `/api/v1/ops/events/${id}/deliveries`, { stationId: w1, item: "water_l", qty: 50 }, bearer(t))).body.data.delivery.id;
  const dP = (await api<{ data: { delivery: { id: number } } }>("POST", `/api/v1/ops/events/${id}/deliveries`, { stationId: p1, item: "กรวย", qty: 20 }, bearer(t))).body.data.delivery.id;
  return { id, t, w1, p1, dW, dP };
}

// เปิดลิงก์ → ได้ cookie ของงาน
async function open(url: string) {
  const path = new URL(url).pathname;
  const res = await fetch(`${baseUrl()}${path}`, { redirect: "manual" });
  const set = res.headers.get("set-cookie") ?? "";
  return { res, cookie: set.split(";")[0] };
}
const as = (cookie: string) => ({ headers: { cookie } });

describe("Ops Room — ลิงก์ดูอย่างเดียว", () => {
  beforeEach(resetDb);

  it("เห็นเฉพาะหน้าและฝ่ายที่เลือก ไม่มีเบอร์โทร สั่งการไม่ได้ ติ๊กส่งของได้เฉพาะฝ่ายตัวเอง", async () => {
    const s = await setup();
    const out = (await registerRunner({ email: "x@example.com", handle: "outsider" })).body.data.token;
    expect((await api("POST", `/api/v1/ops/events/${s.id}/share-links`, { label: "x", pages: ["control"] }, bearer(out))).status).toBe(403);
    const mk = await api<{ data: { link: Link } }>("POST", `/api/v1/ops/events/${s.id}/share-links`, { label: "ทีมน้ำ", pages: ["control", "supply"], teams: ["volunteer"] }, bearer(s.t));
    expect(mk.status).toBe(201);
    const { res, cookie } = await open(mk.body.data.link.url);
    expect(res.status).toBe(303);
    expect(res.headers.get("location")).toMatch(new RegExp(`/ops/${s.id}/control$`));
    expect(cookie).toMatch(new RegExp(`^rk_opsv_${s.id}=`));

    const st = await api<{ data: Status }>("GET", `/api/v1/ops/events/${s.id}/status`, undefined, as(cookie));
    expect(st.status).toBe(200);
    expect(st.body.data.stations.map((x) => x.team)).toEqual(["volunteer"]);
    expect(st.body.data.stations[0].people).toEqual([expect.objectContaining({ name: "เอ", phone: null })]);
    expect(st.body.data.unassigned).toEqual([]);
    expect(JSON.stringify(st.body.data)).not.toContain("0811111111");

    // หน้าที่ไม่ได้เลือก / การสั่งการ
    expect((await api("GET", `/api/v1/ops/events/${s.id}/present`, undefined, as(cookie))).status).toBe(401);
    expect((await api("GET", `/api/v1/ops/events/${s.id}/plan`, undefined, as(cookie))).status).toBe(401);
    expect((await api("GET", `/api/v1/ops/events/${s.id}/crew`, undefined, as(cookie))).status).toBe(401);
    expect((await api("POST", `/api/v1/ops/events/${s.id}/control`, { action: "checkin", crewId: 1 }, as(cookie))).status).toBe(401);

    const del = await api<{ data: { deliveries: { id: number }[] } }>("GET", `/api/v1/ops/events/${s.id}/deliveries`, undefined, as(cookie));
    expect(del.body.data.deliveries.map((d) => d.id)).toEqual([s.dW]);
    expect((await api("PATCH", `/api/v1/ops/events/${s.id}/deliveries/${s.dW}`, { delivered: true, by: "รถน้ำ" }, as(cookie))).status).toBe(200);
    expect((await api("PATCH", `/api/v1/ops/events/${s.id}/deliveries/${s.dP}`, { delivered: true }, as(cookie))).status).toBe(404);
    expect((await api("DELETE", `/api/v1/ops/events/${s.id}/deliveries/${s.dW}`, undefined, as(cookie))).status).toBe(401);

    // หน้าเว็บ: หน้าที่ได้ = 200, หน้าที่ไม่ได้ = ไปล็อกอิน, หน้าภาพรวม = พาไปหน้าแรกของลิงก์
    expect((await fetch(`${baseUrl()}/ops/${s.id}/control`, { ...as(cookie), redirect: "manual" })).status).toBe(200);
    expect((await fetch(`${baseUrl()}/ops/${s.id}/crew`, { ...as(cookie), redirect: "manual" })).status).toBe(307);
    const home = await fetch(`${baseUrl()}/ops/${s.id}`, { ...as(cookie), redirect: "manual" });
    expect(home.headers.get("location") ?? "").toMatch(new RegExp(`/ops/${s.id}/control$`));
  }, 120_000); // เปิดหลายหน้าที่ต้องคอมไพล์ครั้งแรกใน next dev

  it("ยกเลิกแล้วใช้ไม่ได้ทันที; cookie ใช้ข้ามงานไม่ได้; ลิงก์ทุกฝ่ายเห็นทุกจุด", async () => {
    const s = await setup();
    const all = (await api<{ data: { link: Link } }>("POST", `/api/v1/ops/events/${s.id}/share-links`, { label: "ผู้สนับสนุน", pages: ["present", "control"] }, bearer(s.t))).body.data.link;
    expect(all.teams).toBeNull();
    const { cookie } = await open(all.url);
    expect((await api<{ data: Status }>("GET", `/api/v1/ops/events/${s.id}/status`, undefined, as(cookie))).body.data.totals.stations).toBe(2);
    const pres = await api<{ data: { stations: { people: { name: string }[] }[] } }>("GET", `/api/v1/ops/events/${s.id}/present`, undefined, as(cookie));
    expect(pres.status).toBe(200);

    // cookie ของงานนี้ส่งไปงานอื่นไม่ได้ (ชื่อ cookie ผูกกับ event id)
    const other = (await createRace(s.t, { title: "งานอื่น" })).body.data.event.id;
    await api("POST", `/api/v1/ops/events/${other}/enable`, undefined, bearer(s.t));
    const forged = cookie.replace(`rk_opsv_${s.id}=`, `rk_opsv_${other}=`);
    expect((await api("GET", `/api/v1/ops/events/${other}/status`, undefined, as(forged))).status).toBe(401);

    const list = await api<{ data: { links: Link[] } }>("GET", `/api/v1/ops/events/${s.id}/share-links`, undefined, bearer(s.t));
    expect(list.body.data.links).toHaveLength(1);
    expect((await api("DELETE", `/api/v1/ops/events/${s.id}/share-links/${all.id}`, undefined, bearer(s.t))).status).toBe(200);
    expect((await api("GET", `/api/v1/ops/events/${s.id}/status`, undefined, as(cookie))).status).toBe(401);
    expect((await open(all.url)).res.status).toBe(404);
  });
});
