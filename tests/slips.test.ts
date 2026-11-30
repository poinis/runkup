import { beforeEach, describe, expect, it } from "vitest";
import { api, baseUrl, resetDb, testDb } from "./helpers";
import { bearer, createRace, organizerDetails, registerRunner, setDistances } from "./fixtures";

type Reg = { id: number; status: string; bibNumber: string | null; reviewNote: string | null; slips: { id: number; url: string; status: string }[] };
const tinyPng = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==", "base64");

async function paidRace() {
  const org = await registerRunner({ email: "org@example.com", handle: "organizer" });
  const t = org.body.data.token;
  const created = await createRace(t);
  const id = created.body.data.event.id;
  await setDistances(t, id, [
    { label: "5K", distanceM: 5000, price: 500, quota: 100, bibPrefix: "A", bibStart: 1 },
    { label: "10K", distanceM: 10000, price: 700, quota: 100, bibPrefix: "B", bibStart: 1001 },
  ]);
  await api("PATCH", `/api/v1/events/${id}`, { organizerDetails }, bearer(t));
  await api("POST", `/api/v1/events/${id}/publish`, undefined, bearer(t));
  const admin = await registerRunner({ email: "admin@example.com", handle: "admin" });
  await testDb().query(`update runners set is_admin = true where handle = 'admin'`);
  await api("POST", `/api/v1/admin/events/${id}/approve`, {}, bearer(admin.body.data.token));
  const ds = await api<{ data: { distances: { id: number }[] } }>("GET", `/api/v1/events/${id}/distances`);
  return { id, orgToken: t, adminToken: admin.body.data.token, d5k: ds.body.data.distances[0].id, d10k: ds.body.data.distances[1].id };
}

async function register(token: string, eventId: number, distanceId: number) {
  const r = await api<{ data: { registration: Reg } }>("POST", `/api/v1/events/${eventId}/registrations`, { distanceId }, bearer(token));
  return r.body.data.registration;
}

async function uploadSlip(token: string, regId: number, bytes: Buffer = tinyPng, type = "image/png") {
  const fd = new FormData();
  fd.append("slip", new Blob([new Uint8Array(bytes)], { type }), "slip.png");
  const res = await fetch(`${baseUrl()}/api/v1/registrations/${regId}/slip`, { method: "POST", headers: { authorization: `Bearer ${token}` }, body: fd });
  return { status: res.status, body: (await res.json()) as { data?: { registration: Reg }; error?: { code: string } } };
}

const review = (token: string, regId: number, outcome: "confirm" | "reject", note?: string) =>
  api<{ data: { registration: Reg } } & { error?: { code: string } }>("POST", `/api/v1/registrations/${regId}/review`, { outcome, note }, bearer(token));

describe("สลิป + ตรวจ + BIB", () => {
  beforeEach(resetDb);

  it("แนบสลิป → pending_review; ผู้จัดกดผ่าน → confirmed + ได้ BIB ตามช่วงของระยะ", async () => {
    const r = await paidRace();
    const me = await registerRunner();
    const reg = await register(me.body.data.token, r.id, r.d5k);
    const up = await uploadSlip(me.body.data.token, reg.id);
    expect(up.status).toBe(201);
    expect(up.body.data!.registration.status).toBe("pending_review");
    expect(up.body.data!.registration.slips).toHaveLength(1);

    const ok = await review(r.orgToken, reg.id, "confirm");
    expect(ok.status).toBe(200);
    expect(ok.body.data.registration.status).toBe("confirmed");
    expect(ok.body.data.registration.bibNumber).toBe("A0001");
  });

  it("BIB ออกเรียงลำดับไม่ซ้ำ แยกตามระยะ", async () => {
    const r = await paidRace();
    const bibs: string[] = [];
    for (let i = 0; i < 3; i++) {
      const u = await registerRunner({ email: `u${i}@example.com`, handle: `user${i}` });
      const reg = await register(u.body.data.token, r.id, i === 2 ? r.d10k : r.d5k);
      await uploadSlip(u.body.data.token, reg.id);
      const ok = await review(r.orgToken, reg.id, "confirm");
      bibs.push(ok.body.data.registration.bibNumber!);
    }
    expect(bibs).toEqual(["A0001", "A0002", "B1001"]);
  });

  it("ไม่ผ่าน → rejected พร้อมเหตุผล; แนบใหม่ได้ → pending_review อีกครั้ง", async () => {
    const r = await paidRace();
    const me = await registerRunner();
    const reg = await register(me.body.data.token, r.id, r.d5k);
    await uploadSlip(me.body.data.token, reg.id);
    const rej = await review(r.orgToken, reg.id, "reject", "ยอดไม่ตรง");
    expect(rej.body.data.registration.status).toBe("rejected");
    expect(rej.body.data.registration.reviewNote).toBe("ยอดไม่ตรง");
    const again = await uploadSlip(me.body.data.token, reg.id);
    expect(again.status).toBe(201);
    expect(again.body.data!.registration.status).toBe("pending_review");
    expect(again.body.data!.registration.slips).toHaveLength(2);
  });

  it("ปฏิเสธต้องมีเหตุผล; สถานะไม่ใช่ pending_review ตรวจไม่ได้; แนบสลิปตอน confirmed ไม่ได้", async () => {
    const r = await paidRace();
    const me = await registerRunner();
    const reg = await register(me.body.data.token, r.id, r.d5k);
    const early = await review(r.orgToken, reg.id, "confirm");
    expect(early.status).toBe(409);
    await uploadSlip(me.body.data.token, reg.id);
    const noNote = await review(r.orgToken, reg.id, "reject");
    expect(noNote.status).toBe(400);
    await review(r.orgToken, reg.id, "confirm");
    const late = await uploadSlip(me.body.data.token, reg.id);
    expect(late.status).toBe(409);
  });

  it("สลิปเปิดได้เฉพาะเจ้าของ/ทีมงาน; คนนอกเปิดไม่ได้ (404)", async () => {
    const r = await paidRace();
    const me = await registerRunner();
    const other = await registerRunner({ email: "o@example.com", handle: "other" });
    const reg = await register(me.body.data.token, r.id, r.d5k);
    const up = await uploadSlip(me.body.data.token, reg.id);
    const url = up.body.data!.registration.slips[0].url;
    expect((await fetch(`${baseUrl()}${url}`, { headers: { authorization: `Bearer ${me.body.data.token}` } })).status).toBe(200);
    expect((await fetch(`${baseUrl()}${url}`, { headers: { authorization: `Bearer ${r.orgToken}` } })).status).toBe(200);
    expect((await fetch(`${baseUrl()}${url}`, { headers: { authorization: `Bearer ${other.body.data.token}` } })).status).toBe(404);
    expect((await fetch(`${baseUrl()}${url}`)).status).toBe(404);
  });

  it("คนที่ไม่ใช่ทีมงานตรวจไม่ได้ (403); organizer กรองรายชื่อตามสถานะได้", async () => {
    const r = await paidRace();
    const me = await registerRunner();
    const reg = await register(me.body.data.token, r.id, r.d5k);
    await uploadSlip(me.body.data.token, reg.id);
    const denied = await review(me.body.data.token, reg.id, "confirm");
    expect(denied.status).toBe(403);
    const list = await api<{ data: { registrations: Reg[] } }>("GET", `/api/v1/events/${r.id}/registrations?status=pending_review`, undefined, bearer(r.orgToken));
    expect(list.body.data.registrations.map((x) => x.id)).toEqual([reg.id]);
    expect(list.body.data.registrations[0].slips).toHaveLength(1);
  });

  it("จำนวนหลักต่อระยะ: prefix 5 + 3 หลัก → 5001", async () => {
    const r = await paidRace();
    await setDistances(r.orgToken, r.id, [{ label: "5K", distanceM: 5000, price: 500, quota: 100, bibPrefix: "5", bibStart: 1, bibDigits: 3 }]);
    const ds = await api<{ data: { distances: { id: number; bibDigits: number }[] } }>("GET", `/api/v1/events/${r.id}/distances`);
    expect(ds.body.data.distances[0].bibDigits).toBe(3);
    const me = await registerRunner();
    const reg = await register(me.body.data.token, r.id, ds.body.data.distances[0].id);
    await uploadSlip(me.body.data.token, reg.id);
    expect((await review(r.orgToken, reg.id, "confirm")).body.data.registration.bibNumber).toBe("5001");
  });

  it("แอดมิน: แท็บสลิปรอตรวจรวมทุกงาน + ป้ายจำนวนบนเมนู; คนอื่นเปิดไม่ได้", async () => {
    const r = await paidRace();
    const me = await registerRunner();
    const reg = await register(me.body.data.token, r.id, r.d5k);
    await uploadSlip(me.body.data.token, reg.id);
    const page = await fetch(`${baseUrl()}/admin/slips`, { headers: { cookie: `rk_session=${r.adminToken}` } });
    expect(page.status).toBe(200);
    const html = await page.text();
    expect(html).toContain("สลิปรอตรวจ");
    expect(html).toContain(`/events/${r.id}/registrations`);
    expect(html).toContain('data-testid="admin-badge"');
    expect((await fetch(`${baseUrl()}/admin/slips`, { headers: { cookie: `rk_session=${r.orgToken}` } })).status).toBe(404);
    // ตรวจแล้วหายจากคิว
    expect((await review(r.adminToken, reg.id, "confirm")).status).toBe(200);
    const after = await (await fetch(`${baseUrl()}/admin/slips`, { headers: { cookie: `rk_session=${r.adminToken}` } })).text();
    expect(after).not.toContain(`/events/${r.id}/registrations`);
    expect(after).not.toContain('data-testid="admin-badge"');
  });
});
