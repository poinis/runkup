import { beforeEach, describe, expect, it } from "vitest";
import { api, resetDb, testDb } from "./helpers";
import { bearer, createMeetup, publish, registerRunner, validRegistration } from "./fixtures";

async function admin() {
  const a = await registerRunner({ email: "admin@example.com", handle: "admin" });
  await testDb().query(`update runners set is_admin = true where handle = 'admin'`);
  return a.body.data.token;
}

describe("แอดมินระงับ", () => {
  beforeEach(resetDb);

  it("ระงับงาน → หายจากรายการสาธารณะ, organizer แก้ไม่ได้; มี audit log", async () => {
    const at = await admin();
    const org = await registerRunner({ email: "org@example.com", handle: "organizer" });
    const mu = await createMeetup(org.body.data.token);
    await publish(org.body.data.token, mu.body.data.event.id);
    const res = await api<{ data: { event: { status: string } } }>("POST", `/api/v1/admin/events/${mu.body.data.event.id}/suspend`, { note: "เนื้อหาไม่เหมาะสม" }, bearer(at));
    expect(res.status).toBe(200);
    expect(res.body.data.event.status).toBe("suspended");
    const list = await api<{ data: { events: unknown[] } }>("GET", "/api/v1/events");
    expect(list.body.data.events).toEqual([]);
    const patch = await api("PATCH", `/api/v1/events/${mu.body.data.event.id}`, { title: "x" }, bearer(org.body.data.token));
    expect(patch.status).toBe(409);
    const audit = await api<{ data: { actions: { action: string; note: string | null }[] } }>("GET", "/api/v1/admin/audit", undefined, bearer(at));
    expect(audit.body.data.actions[0].action).toBe("suspend_event");
    expect(audit.body.data.actions[0].note).toBe("เนื้อหาไม่เหมาะสม");
  });

  it("ระงับ runner → ล็อกอิน/เรียก API ไม่ได้ (403 account_suspended); ยกเลิกระงับได้", async () => {
    const at = await admin();
    const me = await registerRunner();
    const meId = (await api<{ data: { runner: { runnerId: string } } }>("GET", "/api/v1/me", undefined, bearer(me.body.data.token))).body.data.runner.runnerId;
    const sus = await api("POST", `/api/v1/admin/runners/${meId}/suspend`, { note: "spam" }, bearer(at));
    expect(sus.status).toBe(200);
    const blocked = await api<{ error: { code: string } }>("GET", "/api/v1/me", undefined, bearer(me.body.data.token));
    expect(blocked.status).toBe(403);
    expect(blocked.body.error.code).toBe("account_suspended");
    const login = await api<{ error: { code: string } }>("POST", "/api/v1/auth/email/login", { email: validRegistration.email, password: validRegistration.password });
    expect(login.status).toBe(403);
    await api("POST", `/api/v1/admin/runners/${meId}/unsuspend`, {}, bearer(at));
    const ok = await api("GET", "/api/v1/me", undefined, bearer(me.body.data.token));
    expect(ok.status).toBe(200);
  });

  it("แอดมินดูรายการ runners/events ได้; คนธรรมดา 403", async () => {
    const at = await admin();
    const me = await registerRunner();
    const runnersList = await api<{ data: { runners: { handle: string }[] } }>("GET", "/api/v1/admin/runners?q=oat", undefined, bearer(at));
    expect(runnersList.body.data.runners.map((r) => r.handle)).toEqual(["oat"]);
    const eventsList = await api<{ data: { events: unknown[] } }>("GET", "/api/v1/admin/events", undefined, bearer(at));
    expect(eventsList.status).toBe(200);
    expect((await api("GET", "/api/v1/admin/runners", undefined, bearer(me.body.data.token))).status).toBe(403);
  });
});

describe("ลบบัญชี", () => {
  beforeEach(resetDb);

  it("ต้องยืนยันรหัสผ่าน; ลบแล้ว โปรไฟล์ 404, login ไม่ได้, organizer ยังเห็นการสมัครชื่อ anonymized, self-reported หาย verified คงอยู่", async () => {
    const org = await registerRunner({ email: "org@example.com", handle: "organizer" });
    const mu = await createMeetup(org.body.data.token, { startsAt: new Date(Date.now() + 30 * 60_000).toISOString(), registrationClosesAt: new Date(Date.now() + 29 * 60_000).toISOString() });
    await publish(org.body.data.token, mu.body.data.event.id);
    const me = await registerRunner();
    const t = me.body.data.token;
    const reg = await api<{ data: { registration: { id: number } } }>("POST", `/api/v1/events/${mu.body.data.event.id}/registrations`, {}, bearer(t));
    await api("POST", `/api/v1/events/${mu.body.data.event.id}/attendance`, { registrationIds: [reg.body.data.registration.id] }, bearer(org.body.data.token));
    await api("POST", "/api/v1/me/records", { eventTitle: "งานนอก", date: "2025-01-01", distanceM: 5000 }, bearer(t));

    const wrong = await api<{ error: { code: string } }>("DELETE", "/api/v1/me", { password: "wrong" }, bearer(t));
    expect(wrong.status).toBe(401);
    const del = await api<{ data: { deleted: boolean } }>("DELETE", "/api/v1/me", { password: validRegistration.password }, bearer(t));
    expect(del.status).toBe(200);

    expect((await api("GET", "/api/v1/runners/oat")).status).toBe(404);
    expect((await api("GET", "/api/v1/me", undefined, bearer(t))).status).toBe(401);
    const login = await api("POST", "/api/v1/auth/email/login", { email: validRegistration.email, password: validRegistration.password });
    expect(login.status).toBe(401);

    const list = await api<{ data: { registrations: { runner: { fullName: string; nickname: string; runnerId: string } }[] } }>(
      "GET",
      `/api/v1/events/${mu.body.data.event.id}/registrations`,
      undefined,
      bearer(org.body.data.token),
    );
    expect(list.body.data.registrations).toHaveLength(1);
    expect(list.body.data.registrations[0].runner.fullName).toMatch(/^Runner RK-\d{6}$/);
    expect(list.body.data.registrations[0].runner.nickname).toMatch(/^Runner RK-\d{6}$/);

    const recs = await testDb().query(`select source from running_records order by id`);
    expect(recs.rows.map((r) => r.source)).toEqual(["meetup_checkin"]);
    const priv = await testDb().query(`select count(*)::int as n from runner_private`);
    expect(priv.rows[0].n).toBe(0);
    const ids = await testDb().query(`select count(*)::int as n from auth_identities`);
    expect(ids.rows[0].n).toBe(1); // เหลือแค่ของ organizer
  });

  it("บัญชี LINE อย่างเดียว ลบด้วย confirm: true ได้", async () => {
    // สร้างผ่าน LINE mock
    const base = process.env.TEST_BASE_URL;
    const { baseUrl } = await import("./helpers");
    const start = await fetch(`${baseUrl()}/api/v1/auth/line/start?mode=login`, { redirect: "manual" });
    const state = new URL(start.headers.get("location")!).searchParams.get("state")!;
    const stateCookie = start.headers.get("set-cookie")!.split(";")[0];
    const cb = await fetch(`${baseUrl()}/api/v1/auth/line/callback?mock=1&code=${encodeURIComponent("mock:U9:ซี")}&state=${state}`, { redirect: "manual", headers: { cookie: stateCookie } });
    const pending = cb.headers.getSetCookie().find((c) => c.startsWith("rk_line_pending="))!.split(";")[0];
    const { email: _e, password: _p, ...noCreds } = validRegistration;
    const reg = await api<{ data: { token: string } }>("POST", "/api/v1/auth/email/register", { ...noCreds, handle: "cee" }, { headers: { cookie: pending } });
    const noConfirm = await api("DELETE", "/api/v1/me", {}, bearer(reg.body.data.token));
    expect(noConfirm.status).toBe(400);
    const del = await api("DELETE", "/api/v1/me", { confirm: true }, bearer(reg.body.data.token));
    expect(del.status).toBe(200);
    void base;
  });
});
