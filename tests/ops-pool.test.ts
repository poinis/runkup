import { beforeEach, describe, expect, it } from "vitest";
import { api, resetDb } from "./helpers";
import { bearer, createRace, publish, registerRunner, setDistances } from "./fixtures";

type Entry = { runnerId: number; handle: string; status: string; tags: string[]; note: string | null; stats: { events: number; came: number; bad: number; avgScore: number | null }; history: { title: string; status: string; came: boolean }[] };

async function race(t: string, title: string, auto = true) {
  const id = (await createRace(t, { title })).body.data.event.id;
  await setDistances(t, id, [{ label: "10K", distanceM: 10000, price: 0, quota: 100 }]);
  await publish(t, id);
  await api("POST", `/api/v1/ops/events/${id}/enable`, undefined, bearer(t));
  const w = (await api<{ data: { station: { id: number } } }>("POST", `/api/v1/ops/events/${id}/stations`, { kind: "water", lng: 100.5, lat: 13.7, needCount: 3, openVolunteer: true }, bearer(t))).body.data.station.id;
  await api("PUT", `/api/v1/ops/events/${id}/volunteers`, { open: true, auto }, bearer(t));
  return { id, w };
}
const pool = async (t: string) => (await api<{ data: { pool: Entry[] } }>("GET", "/api/v1/ops/pool", undefined, bearer(t))).body.data.pool;

describe("Ops Room — คลังอาสาข้ามงาน", () => {
  beforeEach(resetDb);

  it("รับเข้าคลังครั้งเดียวใช้ได้ทุกงานของผู้จัด; คลังแยกต่อผู้จัด; ไม่รับ = สมัครงานของผู้จัดไม่ได้", async () => {
    const t = (await registerRunner({ email: "org@example.com", handle: "organizer" })).body.data.token;
    const vol = (await registerRunner({ email: "v@example.com", handle: "vol1" })).body.data.token;
    const A = await race(t, "งาน A");
    const B = await race(t, "งาน B");

    const a = await api<{ data: { id: number; status: string; firstTime: boolean } }>("POST", `/api/v1/events/${A.id}/volunteer`, { prefs: [A.w] }, bearer(vol));
    expect(a.body.data).toMatchObject({ status: "pending", firstTime: true });
    expect((await pool(t)).map((p) => p.status)).toEqual(["pending"]);
    await api("PATCH", `/api/v1/ops/events/${A.id}/volunteers/${a.body.data.id}`, { action: "approve", stationId: A.w }, bearer(t));
    expect((await pool(t))[0].status).toBe("approved");

    // งานที่สองของผู้จัดเดียวกัน: ได้ตำแหน่งทันที
    const b = await api<{ data: { status: string; firstTime: boolean } }>("POST", `/api/v1/events/${B.id}/volunteer`, { prefs: [B.w] }, bearer(vol));
    expect(b.body.data).toMatchObject({ status: "confirmed", firstTime: false });

    // ผู้จัดอีกคน = คลังของตัวเอง เริ่มใหม่
    const t2 = (await registerRunner({ email: "org2@example.com", handle: "org2" })).body.data.token;
    const C = await race(t2, "งาน C ของผู้จัดอีกคน");
    expect((await api<{ data: { status: string } }>("POST", `/api/v1/events/${C.id}/volunteer`, { prefs: [C.w] }, bearer(vol))).body.data.status).toBe("pending");
    const runnerId = (await pool(t))[0].runnerId;
    expect((await api("PATCH", `/api/v1/ops/pool/${runnerId}`, { status: "rejected" }, bearer(t2))).status).toBe(200); // คลังของ org2 เอง
    expect((await pool(t))[0].status).toBe("approved"); // คลังของ org1 ไม่เปลี่ยน

    // org1 ไม่รับ → สมัครงานใหม่ของ org1 ไม่ได้
    await api("PATCH", `/api/v1/ops/pool/${runnerId}`, { status: "rejected" }, bearer(t));
    const D = await race(t, "งาน D");
    const d = await api<{ error: { code: string } }>("POST", `/api/v1/events/${D.id}/volunteer`, { prefs: [D.w] }, bearer(vol));
    expect(d.status).toBe(403);
    expect(d.body.error.code).toBe("pool_rejected");
    // คนนอกแก้คลังของคนอื่นไม่ได้ (ไม่พบในคลังของตัวเอง)
    const x = (await registerRunner({ email: "x@example.com", handle: "outsider" })).body.data.token;
    expect((await api("PATCH", `/api/v1/ops/pool/${runnerId}`, { status: "approved" }, bearer(x))).status).toBe(404);
  });

  it("เพิ่มจากคลังลงจุดได้ทันที; แท็ก/หมายเหตุอาสาไม่เห็น; สถิติและประวัติข้ามงาน", async () => {
    const t = (await registerRunner({ email: "org@example.com", handle: "organizer" })).body.data.token;
    const vol = (await registerRunner({ email: "v@example.com", handle: "vol1" })).body.data.token;
    const A = await race(t, "งาน A", false);
    const a = await api<{ data: { id: number } }>("POST", `/api/v1/events/${A.id}/volunteer`, { prefs: [A.w] }, bearer(vol));
    await api("PATCH", `/api/v1/ops/events/${A.id}/volunteers/${a.body.data.id}`, { action: "approve", stationId: A.w }, bearer(t));
    await api("PATCH", `/api/v1/ops/events/${A.id}/volunteers/${a.body.data.id}`, { action: "rate", score: 4 }, bearer(t));
    const crewA = (await api<{ data: { crew: { id: number }[] } }>("GET", `/api/v1/ops/events/${A.id}/crew`, undefined, bearer(t))).body.data.crew[0].id;
    await api("POST", `/api/v1/ops/events/${A.id}/control`, { action: "checkin", crewId: crewA }, bearer(t));

    const [p] = await pool(t);
    await api("PATCH", `/api/v1/ops/pool/${p.runnerId}`, { tags: ["จุดน้ำ", "มีรถ", "จุดน้ำ"], note: "ขยันมาก" }, bearer(t));
    const [p2] = await pool(t);
    expect(p2).toMatchObject({ tags: ["จุดน้ำ", "มีรถ"], note: "ขยันมาก", stats: { events: 1, came: 1, bad: 0, avgScore: 4 } });
    expect(p2.history).toEqual([expect.objectContaining({ title: "งาน A", status: "confirmed", came: true })]);

    // งานใหม่: อาสาอยู่ในรายชื่อเพิ่มจากคลัง → ลงจุดเลย
    const B = await race(t, "งาน B", false);
    const cands = await api<{ data: { candidates: { runnerId: number }[] } }>("GET", `/api/v1/ops/events/${B.id}/volunteers/pool`, undefined, bearer(t));
    expect(cands.body.data.candidates.map((c) => c.runnerId)).toEqual([p.runnerId]);
    expect((await api("POST", `/api/v1/ops/events/${B.id}/volunteers/pool`, { runnerId: p.runnerId, stationId: B.w }, bearer(t))).status).toBe(201);
    expect((await api("POST", `/api/v1/ops/events/${B.id}/volunteers/pool`, { runnerId: p.runnerId, stationId: B.w }, bearer(t))).status).toBe(409);
    expect((await api<{ data: { candidates: unknown[] } }>("GET", `/api/v1/ops/events/${B.id}/volunteers/pool`, undefined, bearer(t))).body.data.candidates).toEqual([]);
    const crewB = (await api<{ data: { crew: { runnerId: number | null; source: string }[] } }>("GET", `/api/v1/ops/events/${B.id}/crew`, undefined, bearer(t))).body.data.crew;
    expect(crewB).toEqual([expect.objectContaining({ source: "volunteer" })]);

    const mine = await api<{ data: { items: { event: { title: string }; status: string }[] } }>("GET", "/api/v1/me/volunteer", undefined, bearer(vol));
    expect(mine.body.data.items.map((i) => [i.event.title, i.status])).toContainEqual(["งาน B", "confirmed"]);
    expect(JSON.stringify(mine.body.data)).not.toContain("ขยันมาก");
    expect(JSON.stringify(mine.body.data)).not.toContain("มีรถ");

    // ผู้ควบคุมใช้คลังไม่ได้
    const ctl = (await registerRunner({ email: "c@example.com", handle: "ctl" })).body.data.token;
    await api("POST", `/api/v1/events/${B.id}/roles`, { handle: "ctl", role: "controller" }, bearer(t));
    expect((await api("GET", `/api/v1/ops/events/${B.id}/volunteers/pool`, undefined, bearer(ctl))).status).toBe(403);
    expect(await pool(ctl)).toEqual([]);
  });
});
