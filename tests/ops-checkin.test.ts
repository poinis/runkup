import { beforeEach, describe, expect, it } from "vitest";
import { api, baseUrl, resetDb, testDb } from "./helpers";
import { bearer, createRace, registerRunner } from "./fixtures";

// PNG 1×1
const PNG = Uint8Array.from(Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64"));
const W1 = { lng: 100.5, lat: 13.7 };

type Login = { token: string; station: { id: number; code: string; radiusM: number }; window: { isOpen: boolean; anytime: boolean }; crew: { id: number; name: string; status: string; bound: boolean; phone?: string }[] };

async function setup() {
  const org = await registerRunner({ email: "org@example.com", handle: "organizer" });
  const t = org.body.data.token;
  const id = (await createRace(t)).body.data.event.id; // ยังเป็นร่าง = เช็กอินได้ทุกเวลา
  await api("POST", `/api/v1/ops/events/${id}/enable`, undefined, bearer(t));
  const st = (await api<{ data: { station: { id: number } } }>("POST", `/api/v1/ops/events/${id}/stations`, { kind: "water", ...W1 }, bearer(t))).body.data.station.id;
  const other = (await api<{ data: { station: { id: number } } }>("POST", `/api/v1/ops/events/${id}/stations`, { kind: "medical", lng: 100.52, lat: 13.72 }, bearer(t))).body.data.station.id;
  const a = (await api<{ data: { crew: { id: number } } }>("POST", `/api/v1/ops/events/${id}/crew`, { name: "สมหญิง", phone: "0811111111", team: "volunteer", stationId: st }, bearer(t))).body.data.crew.id;
  const b = (await api<{ data: { crew: { id: number } } }>("POST", `/api/v1/ops/events/${id}/crew`, { name: "มานะ", team: "volunteer", stationId: st }, bearer(t))).body.data.crew.id;
  const c = (await api<{ data: { crew: { id: number } } }>("POST", `/api/v1/ops/events/${id}/crew`, { name: "ปิติ", team: "medical", stationId: other }, bearer(t))).body.data.crew.id;
  return { id, t, st, a, b, c };
}
const login = (eventId: number, code: string) => api<{ data: Login; error?: { code: string } }>("POST", "/api/v1/ops/checkin/login", { eventId, code });

async function checkin(fields: Record<string, string | number>, photo = true) {
  const fd = new FormData();
  for (const [k, v] of Object.entries(fields)) fd.append(k, String(v));
  if (photo) fd.append("photo", new Blob([PNG as BlobPart], { type: "image/png" }), "p.png");
  const res = await fetch(`${baseUrl()}/api/v1/ops/checkin`, { method: "POST", body: fd });
  return { status: res.status, body: (await res.json()) as { data?: { result: string; distanceM: number; radiusM: number }; error?: { code: string } } };
}

describe("Ops Room — เช็กอินภาคสนาม", () => {
  beforeEach(resetDb);

  it("ใส่รหัสจุด → token + รายชื่อที่จุด (ไม่มีเบอร์); รหัสผิด 404; ไม่ใช้ตัวพิมพ์ใหญ่เล็ก", async () => {
    const s = await setup();
    expect((await login(s.id, "ZZ9")).status).toBe(404);
    const r = await login(s.id, "w1");
    expect(r.status).toBe(200);
    expect(r.body.data.station.code).toBe("W1");
    expect(r.body.data.window).toMatchObject({ isOpen: true, anytime: true });
    expect(r.body.data.crew.map((c) => c.name).sort()).toEqual(["มานะ", "สมหญิง"]);
    expect(r.body.data.crew.every((c) => c.phone === undefined)).toBe(true);
  });

  it("เช็กอินในรัศมี = ok, นอกรัศมี = outside; ต้องมีรูป+GPS; ผูกมือถือเครื่องแรก; คนจุดอื่น/ token ปลอม ไม่ได้", async () => {
    const s = await setup();
    const { token } = (await login(s.id, "W1")).body.data;
    expect((await checkin({ token, crewId: s.a, lat: W1.lat, lng: W1.lng, device: "dev-1" }, false)).body.error!.code).toBe("photo_required");
    expect((await checkin({ token, crewId: s.a, device: "dev-1" })).body.error!.code).toBe("no_gps");

    const ok = await checkin({ token, crewId: s.a, lat: W1.lat + 0.0003, lng: W1.lng, device: "dev-1" });
    expect(ok.status).toBe(201);
    expect(ok.body.data).toMatchObject({ result: "ok", radiusM: 150 });
    expect(ok.body.data!.distanceM).toBeGreaterThan(20);
    expect(ok.body.data!.distanceM).toBeLessThan(50);

    const far = await checkin({ token, crewId: s.b, lat: W1.lat + 0.01, lng: W1.lng, device: "dev-2" });
    expect(far.body.data).toMatchObject({ result: "outside" });
    expect(far.body.data!.distanceM).toBeGreaterThan(1000);

    const other = await checkin({ token, crewId: s.a, lat: W1.lat, lng: W1.lng, device: "dev-9" });
    expect(other.status).toBe(409);
    expect(other.body.error!.code).toBe("other_device");
    expect((await checkin({ token, crewId: s.c, lat: W1.lat, lng: W1.lng })).body.error!.code).toBe("not_here");
    expect((await checkin({ token: "fake.token", crewId: s.a, lat: W1.lat, lng: W1.lng })).status).toBe(401);

    const st = await api<{ data: Login }>("GET", "/api/v1/ops/checkin/status", undefined, { headers: { "x-ops-token": token } });
    const somying = st.body.data.crew.find((c) => c.id === s.a)!;
    expect(somying).toMatchObject({ status: "checked_in", bound: true });

    // รูปเช็กอิน: ผู้จัดเปิดได้ คนนอกไม่ได้
    const [{ photo_path }] = (await testDb().query<{ photo_path: string }>("select photo_path from ops_checkins where crew_id = $1", [s.a])).rows;
    expect(photo_path).toMatch(new RegExp(`^ops/${s.id}/`));
    expect((await fetch(`${baseUrl()}/api/v1/files/${photo_path}`, { headers: { authorization: `Bearer ${s.t}` } })).status).toBe(200);
    const out = (await registerRunner({ email: "x@example.com", handle: "outsider" })).body.data.token;
    expect((await fetch(`${baseUrl()}/api/v1/files/${photo_path}`, { headers: { authorization: `Bearer ${out}` } })).status).toBe(404);
  });

  it("ช่วงเวลา: งานเผยแพร่แล้วเช็กอินได้เฉพาะช่วงวันงาน; เช็กเอาต์ก่อนเลิกเกิน 10 นาทีต้องมีเหตุผล; เช็กเอาต์ซ้ำ 409", async () => {
    const s = await setup();
    const { token } = (await login(s.id, "W1")).body.data;
    // เผยแพร่ + วันงานอยู่อีก 30 วัน → ปิด
    await testDb().query("update events set status = 'published', starts_at = now() + interval '30 days' where id = $1", [s.id]);
    const closed = await checkin({ token, crewId: s.a, lat: W1.lat, lng: W1.lng });
    expect(closed.status).toBe(403);
    expect(closed.body.error!.code).toBe("closed");

    // ปล่อยตัวอีก 1 ชม. (เปิดตั้งแต่ −3 ชม.), จุดเลิก +3 ชม.
    await testDb().query("update events set starts_at = now() + interval '1 hour' where id = $1", [s.id]);
    const end = new Date(Date.now() + 7 * 3600e3 + 3 * 3600e3);
    const hm = `${String(end.getUTCHours()).padStart(2, "0")}:${String(end.getUTCMinutes()).padStart(2, "0")}`;
    await testDb().query("update ops_stations set shift_end = $1 where id = $2", [hm, s.st]);
    expect((await checkin({ token, crewId: s.a, lat: W1.lat, lng: W1.lng })).status).toBe(201);

    const early = await api<{ error: { code: string } }>("POST", "/api/v1/ops/checkout", { token, crewId: s.a, lat: W1.lat, lng: W1.lng });
    expect(early.status).toBe(409);
    expect(early.body.error.code).toBe("need_reason");
    const out = await api<{ data: { result: string } }>("POST", "/api/v1/ops/checkout", { token, crewId: s.a, lat: W1.lat, lng: W1.lng, note: "ไม่สบาย" });
    expect(out.status).toBe(200);
    expect(out.body.data.result).toBe("ok");
    expect((await api("POST", "/api/v1/ops/checkout", { token, crewId: s.a, note: "x" })).status).toBe(409);
    const [row] = (await testDb().query<{ status: string }>("select status from ops_crew where id = $1", [s.a])).rows;
    expect(row.status).toBe("done");
    expect((await api("POST", "/api/v1/ops/checkout", { token, crewId: s.b, note: "x" })).status).toBe(400); // ยังไม่ได้เช็กอิน
  });

  it("แจ้งเหตุ: บันทึกพร้อมจุด/คน/พิกัด; ประเภทผิด 400", async () => {
    const s = await setup();
    const { token } = (await login(s.id, "W1")).body.data;
    const fd = new FormData();
    fd.append("token", token);
    fd.append("kind", "injury");
    fd.append("note", "นักวิ่งข้อเท้าพลิก");
    fd.append("crewId", String(s.a));
    fd.append("lat", String(W1.lat));
    fd.append("lng", String(W1.lng));
    const r = await fetch(`${baseUrl()}/api/v1/ops/incident`, { method: "POST", body: fd });
    expect(r.status).toBe(201);
    const [inc] = (await testDb().query<{ kind: string; note: string; station_id: number; crew_id: number; status: string }>("select * from ops_incidents where event_id = $1", [s.id])).rows;
    expect(inc).toMatchObject({ kind: "injury", note: "นักวิ่งข้อเท้าพลิก", station_id: s.st, crew_id: s.a, status: "new" });
    const bad = new FormData();
    bad.append("token", token);
    bad.append("kind", "alien");
    expect((await fetch(`${baseUrl()}/api/v1/ops/incident`, { method: "POST", body: bad })).status).toBe(400);
  });
});
