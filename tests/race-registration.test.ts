import { beforeEach, describe, expect, it } from "vitest";
import { api, baseUrl, resetDb, testDb } from "./helpers";
import { bearer, createRace, organizerDetails, registerRunner, setDistances } from "./fixtures";

type Reg = { id: number; status: string; totalAmount: number; expiresAt: string | null; distance: { label: string } | null; addons: { name: string; price: number }[] };
type RegRes = { status: number; body: { data?: { registration: Reg }; error?: { code: string; message: string } } };

async function publishedRace(opts: { quota?: number; price?: number; free?: boolean; requiredPrivateFields?: string[]; paymentWindowHours?: number } = {}) {
  const org = await registerRunner({ email: "org@example.com", handle: "organizer" });
  const t = org.body.data.token;
  const created = await createRace(t);
  const id = created.body.data.event.id;
  await setDistances(t, id, [
    { label: "5K", distanceM: 5000, price: opts.free ? 0 : (opts.price ?? 500), quota: opts.quota ?? 100 },
    { label: "10K", distanceM: 10000, price: opts.free ? 0 : 700, quota: 5 },
  ]);
  await api("PUT", `/api/v1/events/${id}/addons`, { addons: [{ name: "เสื้อเพิ่ม", price: 350 }] }, bearer(t));
  await api("PATCH", `/api/v1/events/${id}`, { organizerDetails, requiredPrivateFields: opts.requiredPrivateFields ?? [], paymentWindowHours: opts.paymentWindowHours ?? 24 }, bearer(t));
  await api("POST", `/api/v1/events/${id}/publish`, undefined, bearer(t));
  if (!opts.free) {
    const admin = await registerRunner({ email: "admin@example.com", handle: "admin" });
    await testDb().query(`update runners set is_admin = true where handle = 'admin'`);
    await api("POST", `/api/v1/admin/events/${id}/approve`, {}, bearer(admin.body.data.token));
  }
  const ds = await api<{ data: { distances: { id: number; label: string }[] } }>("GET", `/api/v1/events/${id}/distances`);
  const addons = await api<{ data: { addons: { id: number }[] } }>("GET", `/api/v1/events/${id}/addons`);
  return { id, orgToken: t, d5k: ds.body.data.distances[0].id, d10k: ds.body.data.distances[1].id, addonId: addons.body.data.addons[0].id };
}

const join = (token: string, eventId: number, body: Record<string, unknown>) =>
  api<RegRes["body"]>("POST", `/api/v1/events/${eventId}/registrations`, body, bearer(token)) as Promise<RegRes>;

describe("สมัคร Race", () => {
  beforeEach(resetDb);

  it("เลือกระยะ + add-on → pending_payment พร้อมยอดรวม เวลาหมดอายุ และเห็นบัญชีผู้จัด", async () => {
    const r = await publishedRace({ paymentWindowHours: 12 });
    const me = await registerRunner();
    const res = await join(me.body.data.token, r.id, { distanceId: r.d5k, addonIds: [r.addonId] });
    expect(res.status).toBe(201);
    const reg = res.body.data!.registration;
    expect(reg.status).toBe("pending_payment");
    expect(reg.totalAmount).toBe(850);
    expect(reg.distance?.label).toBe("5K");
    const hours = (new Date(reg.expiresAt!).getTime() - Date.now()) / 3_600_000;
    expect(hours).toBeGreaterThan(11.9);
    expect(hours).toBeLessThan(12.1);

    const detail = await api<{ data: { registration: Reg; payment: { bankName: string; bankAccount: string; bankAccountName: string } } }>(
      "GET",
      `/api/v1/registrations/${reg.id}`,
      undefined,
      bearer(me.body.data.token),
    );
    expect(detail.status).toBe(200);
    expect(detail.body.data.payment.bankAccount).toBe("1234567890");
  });

  it("Race ฟรี → confirmed ทันที ไม่มีเวลาหมดอายุ", async () => {
    const r = await publishedRace({ free: true });
    const me = await registerRunner();
    const res = await join(me.body.data.token, r.id, { distanceId: r.d5k });
    expect(res.status).toBe(201);
    expect(res.body.data!.registration.status).toBe("confirmed");
    expect(res.body.data!.registration.expiresAt).toBeNull();
  });

  it("โควตาเต็ม → quota_full; ระยะอื่นยังสมัครได้", async () => {
    const r = await publishedRace();
    const tokens: string[] = [];
    for (let i = 0; i < 6; i++) tokens.push((await registerRunner({ email: `u${i}@example.com`, handle: `user${i}` })).body.data.token);
    for (let i = 0; i < 5; i++) expect((await join(tokens[i], r.id, { distanceId: r.d10k })).status).toBe(201);
    const full = await join(tokens[5], r.id, { distanceId: r.d10k });
    expect(full.status).toBe(409);
    expect(full.body.error?.code).toBe("quota_full");
    expect((await join(tokens[5], r.id, { distanceId: r.d5k })).status).toBe(201);
  });

  it("20 คนแย่ง 10 ที่พร้อมกัน ได้ 10 พอดี", async () => {
    const r = await publishedRace({ quota: 10 });
    const tokens = await Promise.all(Array.from({ length: 20 }, (_, i) => registerRunner({ email: `c${i}@example.com`, handle: `conc${i}` }).then((x) => x.body.data.token)));
    const results = await Promise.all(tokens.map((t) => join(t, r.id, { distanceId: r.d5k })));
    const okCount = results.filter((x) => x.status === 201).length;
    const fullCount = results.filter((x) => x.body.error?.code === "quota_full").length;
    expect(okCount).toBe(10);
    expect(fullCount).toBe(10);
  });

  it("หมดเวลาชำระ → job เปลี่ยนเป็น expired และคืนที่ให้คนอื่น; คนเดิมสมัครใหม่ได้", async () => {
    const r = await publishedRace({ quota: 1 });
    const a = await registerRunner();
    const b = await registerRunner({ email: "b@example.com", handle: "bee" });
    const first = await join(a.body.data.token, r.id, { distanceId: r.d5k });
    expect(first.status).toBe(201);
    expect((await join(b.body.data.token, r.id, { distanceId: r.d5k })).body.error?.code).toBe("quota_full");

    // จำลองเวลาผ่านไป: ตั้ง expires_at เป็นอดีต แล้วสั่งรัน job
    await testDb().query(`update registrations set expires_at = now() - interval '1 minute' where id = $1`, [first.body.data!.registration.id]);
    const job = await fetch(`${baseUrl()}/api/v1/internal/jobs`, { method: "POST", headers: { "x-job-secret": "test-job-secret" } });
    expect(job.status).toBe(200);
    const result = (await job.json()) as { data: { expired: number } };
    expect(result.data.expired).toBe(1);

    const mine = await api<{ data: { registrations: Reg[] } }>("GET", "/api/v1/me/registrations", undefined, bearer(a.body.data.token));
    expect(mine.body.data.registrations[0].status).toBe("expired");
    expect((await join(b.body.data.token, r.id, { distanceId: r.d5k })).status).toBe(201);
  });

  it("ยกเลิกเองคืนที่; ไม่มี distanceId หรือ distance ของงานอื่น → 400", async () => {
    const r = await publishedRace({ quota: 1 });
    const a = await registerRunner();
    const b = await registerRunner({ email: "b@example.com", handle: "bee" });
    const first = await join(a.body.data.token, r.id, { distanceId: r.d5k });
    await api("POST", `/api/v1/registrations/${first.body.data!.registration.id}/cancel`, undefined, bearer(a.body.data.token));
    expect((await join(b.body.data.token, r.id, { distanceId: r.d5k })).status).toBe(201);
    expect((await join(a.body.data.token, r.id, {})).status).toBe(400);
    expect((await join(a.body.data.token, r.id, { distanceId: 999999 })).status).toBe(400);
  });

  it("งานที่ต้องใช้ข้อมูลฉุกเฉิน: ไม่กรอก → private_fields_required; ส่งมาพร้อมสมัครได้", async () => {
    const r = await publishedRace({ requiredPrivateFields: ["emergency", "nationalId"] });
    const me = await registerRunner();
    const t = me.body.data.token;
    const missing = await join(t, r.id, { distanceId: r.d5k });
    expect(missing.status).toBe(400);
    expect(missing.body.error?.code).toBe("private_fields_required");

    const withPrivate = await join(t, r.id, {
      distanceId: r.d5k,
      private: { nationalId: "1234567890123", emergencyName: "แม่", emergencyPhone: "0899999999" },
    });
    expect(withPrivate.status).toBe(201);

    const job = await fetch(`${baseUrl()}/api/v1/internal/jobs`, { method: "POST" });
    expect(job.status).toBe(401);
  });

  it("organizer เห็นรายชื่อพร้อมระยะ/ยอด; คนสมัครดู registration ของคนอื่นไม่ได้", async () => {
    const r = await publishedRace();
    const a = await registerRunner();
    const b = await registerRunner({ email: "b@example.com", handle: "bee" });
    const ra = await join(a.body.data.token, r.id, { distanceId: r.d5k });
    const list = await api<{ data: { registrations: Reg[] } }>("GET", `/api/v1/events/${r.id}/registrations`, undefined, bearer(r.orgToken));
    expect(list.body.data.registrations[0].distance?.label).toBe("5K");
    expect(list.body.data.registrations[0].totalAmount).toBe(500);
    const forbidden = await api("GET", `/api/v1/registrations/${ra.body.data!.registration.id}`, undefined, bearer(b.body.data.token));
    expect(forbidden.status).toBe(403);
  });
});
