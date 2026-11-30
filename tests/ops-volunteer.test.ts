import { beforeEach, describe, expect, it } from "vitest";
import { api, baseUrl, resetDb } from "./helpers";
import { bearer, createRace, publish, registerRunner, setDistances } from "./fixtures";

const PNG = Uint8Array.from(Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64"));
type Pos = { id: number; code: string; taken: number; needCount: number };
type App = { id: number; status: string; prefs: number[]; stationId: number | null; runner: { name: string; phone: string | null }; stats: { came: number }; score?: number | null; payAmount?: number | null; paidAt?: string | null; slipUrl?: string | null; bank?: { account: string | null } | null };
type Mine = { id: number; status: string; station: { code: string } | null; prefs: { code: string }[]; canCancel: boolean; lateCancel: boolean; pay: { amount: number; slipUrl: string | null } | null };

async function setup(auto = false) {
  const t = (await registerRunner({ email: "org@example.com", handle: "organizer" })).body.data.token;
  const id = (await createRace(t)).body.data.event.id;
  await setDistances(t, id, [{ label: "10K", distanceM: 10000, price: 0, quota: 100 }]);
  expect((await publish(t, id)).body.data.event.status).toBe("published");
  await api("POST", `/api/v1/ops/events/${id}/enable`, undefined, bearer(t));
  const add = async (body: object) => (await api<{ data: { station: { id: number } } }>("POST", `/api/v1/ops/events/${id}/stations`, body, bearer(t))).body.data.station.id;
  const w1 = await add({ kind: "water", lng: 100.5, lat: 13.7, needCount: 1, openVolunteer: true, shiftStart: "04:00" });
  const w2 = await add({ kind: "water", lng: 100.51, lat: 13.7, needCount: 2, openVolunteer: true });
  const t1 = await add({ kind: "traffic", lng: 100.52, lat: 13.7, needCount: 1 }); // ไม่เปิดรับ
  await api("PUT", `/api/v1/ops/events/${id}/volunteers`, { open: true, auto, info: "ได้เสื้อ + อาหารเช้า", pay: 300 }, bearer(t));
  const vol = (await registerRunner({ email: "v@example.com", handle: "vol1", fullName: "อาสา หนึ่ง" })).body.data.token;
  const vol2 = (await registerRunner({ email: "v2@example.com", handle: "vol2" })).body.data.token;
  return { id, t, w1, w2, t1, vol, vol2 };
}

describe("Ops Room — อาสาสมัครด้วยบัญชี RunKup", () => {
  beforeEach(resetDb);

  it("สมัคร 1–3 ตำแหน่ง → ผู้จัดอนุมัติลงจุด → เป็น Crew + เช็กอินกดครั้งเดียว", async () => {
    const s = await setup();
    const pub = await api<{ data: { accepting: boolean; positions: Pos[]; info: string; mine: null } }>("GET", `/api/v1/events/${s.id}/volunteer`);
    expect(pub.body.data.accepting).toBe(true);
    expect(pub.body.data.positions.map((p) => p.id)).toEqual([s.w1, s.w2]);

    expect((await api("POST", `/api/v1/events/${s.id}/volunteer`, { prefs: [s.w1] })).status).toBe(401);
    expect((await api("POST", `/api/v1/events/${s.id}/volunteer`, { prefs: [s.t1] }, bearer(s.vol))).status).toBe(400); // จุดไม่เปิดรับ
    const ap = await api<{ data: { status: string; id: number } }>("POST", `/api/v1/events/${s.id}/volunteer`, { prefs: [s.w2, s.w1, s.t1], note: "มีรถ" }, bearer(s.vol));
    expect(ap.status).toBe(201);
    expect(ap.body.data.status).toBe("pending");
    expect((await api("POST", `/api/v1/events/${s.id}/volunteer`, { prefs: [s.w1] }, bearer(s.vol))).status).toBe(409);

    const list = await api<{ data: { applications: App[] } }>("GET", `/api/v1/ops/events/${s.id}/volunteers`, undefined, bearer(s.t));
    expect(list.body.data.applications[0]).toMatchObject({ status: "pending", prefs: [s.w2, s.w1], runner: { name: "อาสา หนึ่ง" } });

    // อาสายังเช็กอินไม่ได้จนกว่าจะยืนยัน
    expect((await api("POST", `/api/v1/me/volunteer/${ap.body.data.id}/checkin`, undefined, bearer(s.vol))).status).toBe(409);
    expect((await api("PATCH", `/api/v1/ops/events/${s.id}/volunteers/${ap.body.data.id}`, { action: "approve", stationId: s.w2 }, bearer(s.vol))).status).toBe(403);
    expect((await api("PATCH", `/api/v1/ops/events/${s.id}/volunteers/${ap.body.data.id}`, { action: "approve", stationId: s.w2 }, bearer(s.t))).status).toBe(200);

    const crew = await api<{ data: { crew: { name: string; source: string; stationId: number; team: string }[] } }>("GET", `/api/v1/ops/events/${s.id}/crew`, undefined, bearer(s.t));
    expect(crew.body.data.crew).toEqual([expect.objectContaining({ name: "อาสา หนึ่ง", source: "volunteer", stationId: s.w2, team: "volunteer" })]);

    const mine = await api<{ data: { items: Mine[] } }>("GET", "/api/v1/me/volunteer", undefined, bearer(s.vol));
    expect(mine.body.data.items[0]).toMatchObject({ status: "confirmed", station: { code: "W2" }, prefs: [{ code: "W2" }, { code: "W1" }], canCancel: true });

    // เช็กอินกดครั้งเดียว → token ใช้กับหน้าเช็กอินเดิมได้
    const ci = await api<{ data: { token: string; crewId: number; eventId: number } }>("POST", `/api/v1/me/volunteer/${ap.body.data.id}/checkin`, undefined, bearer(s.vol));
    expect(ci.status).toBe(200);
    const st = await fetch(`${baseUrl()}/api/v1/ops/checkin/status`, { headers: { "x-ops-token": ci.body.data.token } });
    const sj = (await st.json()) as { data: { station: { code: string }; crew: { id: number }[] } };
    expect(sj.data.station.code).toBe("W2");
    expect(sj.data.crew.map((c) => c.id)).toEqual([ci.body.data.crewId]);
  });

  it("อนุมัติอัตโนมัติเฉพาะอาสาในคลัง ลงตำแหน่งแรกที่ว่าง; ยกเลิกเอง = ออกจากจุด; ผู้จัดปฏิเสธแล้วสมัครซ้ำไม่ได้", async () => {
    const s = await setup(true);
    // ครั้งแรกกับผู้จัดรายนี้ → รอยืนยันแม้เปิดอนุมัติอัตโนมัติ; ผู้จัดยืนยัน = รับเข้าคลัง
    const a = await api<{ data: { status: string; id: number; firstTime: boolean } }>("POST", `/api/v1/events/${s.id}/volunteer`, { prefs: [s.w1, s.w2] }, bearer(s.vol));
    expect(a.body.data).toMatchObject({ status: "pending", firstTime: true });
    await api("PATCH", `/api/v1/ops/events/${s.id}/volunteers/${a.body.data.id}`, { action: "approve", stationId: s.w1 }, bearer(s.t));
    // คนที่สอง: ผู้จัดรับเข้าคลังจากหน้าคลัง แล้วสมัครใหม่ → ได้ตำแหน่งทันที (W1 เต็มแล้ว → W2)
    const b0 = await api<{ data: { id: number } }>("POST", `/api/v1/events/${s.id}/volunteer`, { prefs: [s.w1, s.w2] }, bearer(s.vol2));
    const pool = (await api<{ data: { pool: { runnerId: number; handle: string; status: string }[] } }>("GET", "/api/v1/ops/pool", undefined, bearer(s.t))).body.data.pool;
    expect(pool.map((p) => [p.handle, p.status]).sort()).toEqual([["vol1", "approved"], ["vol2", "pending"]]);
    await api("PATCH", `/api/v1/ops/pool/${pool.find((p) => p.handle === "vol2")!.runnerId}`, { status: "approved" }, bearer(s.t));
    await api("POST", `/api/v1/me/volunteer/${b0.body.data.id}/cancel`, {}, bearer(s.vol2));
    const b = await api<{ data: { status: string; id: number; station: { code: string } } }>("POST", `/api/v1/events/${s.id}/volunteer`, { prefs: [s.w1, s.w2] }, bearer(s.vol2));
    expect(b.body.data).toMatchObject({ status: "confirmed", station: { code: "W2" } });

    const c = await api<{ data: { late: boolean } }>("POST", `/api/v1/me/volunteer/${a.body.data.id}/cancel`, { reason: "ป่วย" }, bearer(s.vol));
    expect(c.body.data.late).toBe(false); // งานปี 2030 ยังไม่ถึงเส้นตาย
    const crew = await api<{ data: { crew: { stationId: number }[] } }>("GET", `/api/v1/ops/events/${s.id}/crew`, undefined, bearer(s.t));
    expect(crew.body.data.crew.map((x) => x.stationId)).toEqual([s.w2]);
    // ยกเลิกแล้วสมัครใหม่ได้
    expect((await api("POST", `/api/v1/events/${s.id}/volunteer`, { prefs: [s.w1] }, bearer(s.vol))).status).toBe(201);

    // ผู้จัดปิดอนุมัติอัตโนมัติ แล้วปฏิเสธคนใหม่
    await api("PUT", `/api/v1/ops/events/${s.id}/volunteers`, { auto: false }, bearer(s.t));
    const v3 = (await registerRunner({ email: "v3@example.com", handle: "vol3" })).body.data.token;
    const p = await api<{ data: { id: number; status: string } }>("POST", `/api/v1/events/${s.id}/volunteer`, { prefs: [s.w2] }, bearer(v3));
    expect(p.body.data.status).toBe("pending");
    await api("PATCH", `/api/v1/ops/events/${s.id}/volunteers/${p.body.data.id}`, { action: "reject", reason: "เต็ม" }, bearer(s.t));
    expect((await api("POST", `/api/v1/events/${s.id}/volunteer`, { prefs: [s.w2] }, bearer(v3))).status).toBe(403);

    // ปิดรับ → สมัครไม่ได้ และหน้าสาธารณะ 404
    await api("PUT", `/api/v1/ops/events/${s.id}/volunteers`, { open: false }, bearer(s.t));
    expect((await api("GET", `/api/v1/events/${s.id}/volunteer`)).status).toBe(404);
  });

  it("คะแนนไม่แสดงให้อาสา; ค่าตอบแทน + บัญชีเข้ารหัส + สลิปที่อาสาเปิดดูได้", async () => {
    const s = await setup(true);
    await api("PUT", "/api/v1/me/bank", { name: "กสิกรไทย", account: "123-4-56789-0", holder: "อาสา หนึ่ง" }, bearer(s.vol));
    const fd = new FormData();
    fd.append("qr", new Blob([PNG as BlobPart], { type: "image/png" }), "qr.png");
    const qr = await fetch(`${baseUrl()}/api/v1/me/bank`, { method: "POST", body: fd, headers: bearer(s.vol).headers });
    const qrUrl = ((await qr.json()) as { data: { bank: { qrUrl: string } } }).data.bank.qrUrl;
    // ยังไม่ได้เป็นอาสาของงานไหน → ผู้จัดเปิด QR ไม่ได้
    expect((await fetch(`${baseUrl()}${qrUrl}`, { headers: bearer(s.t).headers })).status).toBe(404);

    const a = await api<{ data: { id: number } }>("POST", `/api/v1/events/${s.id}/volunteer`, { prefs: [s.w1] }, bearer(s.vol));
    const vid = a.body.data.id;
    await api("PATCH", `/api/v1/ops/events/${s.id}/volunteers/${vid}`, { action: "approve", stationId: s.w1 }, bearer(s.t));
    expect((await fetch(`${baseUrl()}${qrUrl}`, { headers: bearer(s.t).headers })).status).toBe(200);
    expect((await fetch(`${baseUrl()}${qrUrl}`, { headers: bearer(s.vol2).headers })).status).toBe(404);

    await api("PATCH", `/api/v1/ops/events/${s.id}/volunteers/${vid}`, { action: "rate", score: 4, scoreNote: "ขยัน", payAmount: 300 }, bearer(s.t));
    const slip = new FormData();
    slip.append("slip", new Blob([PNG as BlobPart], { type: "image/png" }), "slip.png");
    expect((await fetch(`${baseUrl()}/api/v1/ops/events/${s.id}/volunteers/${vid}`, { method: "POST", body: slip, headers: bearer(s.t).headers })).status).toBe(200);

    const org = (await api<{ data: { applications: App[] } }>("GET", `/api/v1/ops/events/${s.id}/volunteers`, undefined, bearer(s.t))).body.data.applications[0];
    expect(org).toMatchObject({ score: 4, payAmount: 300, bank: { account: "123-4-56789-0" } });
    expect(org.paidAt).not.toBeNull();

    const mine = (await api<{ data: { items: Mine[] } }>("GET", "/api/v1/me/volunteer", undefined, bearer(s.vol))).body.data.items[0];
    expect(JSON.stringify(mine)).not.toContain("ขยัน");
    expect(mine.pay).toMatchObject({ amount: 300 });
    expect((await fetch(`${baseUrl()}${mine.pay!.slipUrl}`, { headers: bearer(s.vol).headers })).status).toBe(200);
    expect((await fetch(`${baseUrl()}${mine.pay!.slipUrl}`, { headers: bearer(s.vol2).headers })).status).toBe(404);

    // ผู้ควบคุมเห็นใบสมัครแต่ไม่เห็นเงิน/คะแนน
    const ctl = (await registerRunner({ email: "c@example.com", handle: "ctl" })).body.data.token;
    await api("POST", `/api/v1/events/${s.id}/roles`, { handle: "ctl", role: "controller" }, bearer(s.t));
    const cv = (await api<{ data: { applications: App[] } }>("GET", `/api/v1/ops/events/${s.id}/volunteers`, undefined, bearer(ctl))).body.data.applications[0];
    expect(cv.score).toBeUndefined();
    expect(cv.bank).toBeUndefined();
  });
});
