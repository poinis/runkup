import { beforeEach, describe, expect, it } from "vitest";
import { api, baseUrl, resetDb } from "./helpers";
import { bearer, createRace, registerRunner } from "./fixtures";

const PNG = Uint8Array.from(Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64"));
type Person = { crewId: number; name: string; state: string; bound: boolean; checkin: { id: number; result: string; photoUrl: string | null } | null };
type Status = { stations: { id: number; code: string; state: string; needCount: number; people: Person[] }[]; unassigned: Person[]; totals: Record<string, number> };
type Incident = { id: number; kind: string; kindLabel: string; status: string; station: { code: string } | null; reporter: { name: string } | null };

async function setup() {
  const org = await registerRunner({ email: "org@example.com", handle: "organizer" });
  const t = org.body.data.token;
  const id = (await createRace(t)).body.data.event.id;
  await api("POST", `/api/v1/ops/events/${id}/enable`, undefined, bearer(t));
  const w1 = (await api<{ data: { station: { id: number } } }>("POST", `/api/v1/ops/events/${id}/stations`, { kind: "water", lng: 100.5, lat: 13.7, needCount: 2 }, bearer(t))).body.data.station.id;
  const m1 = (await api<{ data: { station: { id: number } } }>("POST", `/api/v1/ops/events/${id}/stations`, { kind: "medical", lng: 100.52, lat: 13.72, needCount: 1 }, bearer(t))).body.data.station.id;
  const add = async (name: string, stationId: number | null) => (await api<{ data: { crew: { id: number } } }>("POST", `/api/v1/ops/events/${id}/crew`, { name, team: "volunteer", stationId }, bearer(t))).body.data.crew.id;
  const a = await add("เอ", w1);
  const b = await add("บี", w1);
  const c = await add("ซี", m1);
  await add("ดี", null);
  const ctl = (await registerRunner({ email: "c@example.com", handle: "ctl" })).body.data.token;
  await api("POST", `/api/v1/events/${id}/roles`, { handle: "ctl", role: "controller" }, bearer(t));
  return { id, t, ctl, w1, m1, a, b, c };
}

async function crewCheckin(eventId: number, code: string, crewId: number, lat: number, lng: number, device: string) {
  const token = (await api<{ data: { token: string } }>("POST", "/api/v1/ops/checkin/login", { eventId, code })).body.data.token;
  const fd = new FormData();
  for (const [k, v] of Object.entries({ token, crewId, lat, lng, device })) fd.append(k, String(v));
  fd.append("photo", new Blob([PNG as BlobPart], { type: "image/png" }), "p.png");
  await fetch(`${baseUrl()}/api/v1/ops/checkin`, { method: "POST", body: fd });
  return token;
}
const status = async (eventId: number, token: string) => (await api<{ data: Status }>("GET", `/api/v1/ops/events/${eventId}/status`, undefined, bearer(token))).body.data;

describe("Ops Room — ห้องควบคุม", () => {
  beforeEach(resetDb);

  it("สถานะจุด/คน: ยังไม่มา → บางส่วน → ครบ; นอกรัศมี = รอยืนยัน → ผู้ควบคุมยืนยัน; คนไม่ลงจุดแยกไว้", async () => {
    const s = await setup();
    let st = await status(s.id, s.ctl);
    expect(st.stations.map((x) => [x.code, x.state])).toEqual([
      ["W1", "waiting"],
      ["M1", "waiting"],
    ]);
    expect(st.unassigned.map((p) => p.name)).toEqual(["ดี"]);
    expect(st.totals).toMatchObject({ stations: 2, ready: 0, people: 3, here: 0, pending: 0 });

    await crewCheckin(s.id, "W1", s.a, 13.7, 100.5, "d-a");
    st = await status(s.id, s.ctl);
    expect(st.stations[0].state).toBe("partial");

    await crewCheckin(s.id, "W1", s.b, 13.75, 100.5, "d-b"); // ห่าง ~5.5 กม.
    st = await status(s.id, s.ctl);
    const bee = st.stations[0].people.find((p) => p.crewId === s.b)!;
    expect(bee.state).toBe("outside");
    expect(bee.checkin!.photoUrl).toMatch(/^\/api\/v1\/files\/ops\//);
    expect(st.stations[0].state).toBe("ready"); // นับคนรอยืนยันว่าอยู่หน้างาน
    expect(st.totals).toMatchObject({ here: 1, pending: 1 });

    expect((await api("POST", `/api/v1/ops/events/${s.id}/control`, { action: "confirm", checkinId: bee.checkin!.id }, bearer(s.ctl))).status).toBe(200);
    st = await status(s.id, s.ctl);
    expect(st.stations[0].people.find((p) => p.crewId === s.b)!.state).toBe("ok");
    expect(st.totals).toMatchObject({ ready: 1, here: 2, pending: 0 });
  });

  it("เช็กอิน/เช็กเอาต์แทน, ยกเลิกเช็กเอาต์, ปลดเครื่อง; ผู้ควบคุมแก้แผนไม่ได้; คนนอกดูไม่ได้", async () => {
    const s = await setup();
    const ctl = (body: object) => api<{ error?: { code: string } }>("POST", `/api/v1/ops/events/${s.id}/control`, body, bearer(s.ctl));
    expect((await ctl({ action: "checkin", crewId: s.c })).status).toBe(200);
    expect((await ctl({ action: "checkin", crewId: s.c })).status).toBe(409);
    let st = await status(s.id, s.t);
    expect(st.stations.find((x) => x.id === s.m1)!.state).toBe("ready");
    expect((await ctl({ action: "checkout", crewId: s.c })).status).toBe(200);
    st = await status(s.id, s.t);
    expect(st.stations.find((x) => x.id === s.m1)!.state).toBe("closed");
    expect((await ctl({ action: "undo-checkout", crewId: s.c })).status).toBe(200);
    expect((await status(s.id, s.t)).stations.find((x) => x.id === s.m1)!.people[0].state).toBe("ok");

    await crewCheckin(s.id, "W1", s.a, 13.7, 100.5, "phone-1");
    expect((await status(s.id, s.t)).stations[0].people.find((p) => p.crewId === s.a)!.bound).toBe(true);
    expect((await ctl({ action: "unbind", crewId: s.a })).status).toBe(200);
    expect((await status(s.id, s.t)).stations[0].people.find((p) => p.crewId === s.a)!.bound).toBe(false);

    expect((await api("PATCH", `/api/v1/ops/events/${s.id}/crew/${s.a}`, { stationId: null }, bearer(s.ctl))).status).toBe(403);
    expect((await api("PUT", `/api/v1/ops/events/${s.id}/settings`, { schedule: "05:00 ปล่อยตัว" }, bearer(s.ctl))).status).toBe(403);
    const out = (await registerRunner({ email: "x@example.com", handle: "outsider" })).body.data.token;
    expect((await api("GET", `/api/v1/ops/events/${s.id}/status`, undefined, bearer(out))).status).toBe(403);
  });

  it("เหตุการณ์: รายการพร้อมจุด/ผู้แจ้ง, รับเรื่อง → ปิด → เปิดใหม่, นับในตัวเลขรวม", async () => {
    const s = await setup();
    const token = await crewCheckin(s.id, "W1", s.a, 13.7, 100.5, "d-a");
    const fd = new FormData();
    fd.append("token", token);
    fd.append("kind", "medical");
    fd.append("crewId", String(s.a));
    await fetch(`${baseUrl()}/api/v1/ops/incident`, { method: "POST", body: fd });

    const list = await api<{ data: { incidents: Incident[] } }>("GET", `/api/v1/ops/events/${s.id}/incidents`, undefined, bearer(s.ctl));
    const inc = list.body.data.incidents[0];
    expect(inc).toMatchObject({ kind: "medical", kindLabel: "หมดสติ / เจ็บป่วย", status: "new", station: { code: "W1" }, reporter: { name: "เอ" } });
    expect((await status(s.id, s.ctl)).totals.incidents).toBe(1);

    for (const [action, want] of [["accept", "accepted"], ["close", "closed"], ["reopen", "new"]] as const) {
      expect((await api("POST", `/api/v1/ops/events/${s.id}/incidents/${inc.id}`, { action }, bearer(s.ctl))).status).toBe(200);
      const again = await api<{ data: { incidents: Incident[] } }>("GET", `/api/v1/ops/events/${s.id}/incidents`, undefined, bearer(s.ctl));
      expect(again.body.data.incidents[0].status).toBe(want);
    }
  });

  it("ผู้จัดตั้งช่วงเช็กอินและกำหนดการ; เวลาผิดรูปแบบ = 400; สถานะห้องควบคุมคืนกำหนดการ", async () => {
    const s = await setup();
    const r = await api<{ data: { checkinOpen: string; checkinClose: string; schedule: string } }>("PUT", `/api/v1/ops/events/${s.id}/settings`, { checkinOpen: "03:30", checkinClose: "09:00", schedule: "04:00 ทีมงานถึงจุด\n05:00 ปล่อยตัว 10K" }, bearer(s.t));
    expect(r.body.data).toMatchObject({ checkinOpen: "03:30", checkinClose: "09:00" });
    expect((await api("PUT", `/api/v1/ops/events/${s.id}/settings`, { checkinOpen: "3:30" }, bearer(s.t))).status).toBe(400);
    const st = await api<{ data: { event: { schedule: string; window: { open: string; close: string } } } }>("GET", `/api/v1/ops/events/${s.id}/status`, undefined, bearer(s.ctl));
    expect(st.body.data.event.schedule).toContain("ปล่อยตัว 10K");
    expect(st.body.data.event.window).toMatchObject({ open: "03:30", close: "09:00" });
  });
});
