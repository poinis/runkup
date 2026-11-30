import { beforeEach, describe, expect, it } from "vitest";
import { api, baseUrl, resetDb, testDb } from "./helpers";
import { bearer, createMeetup, createRace, organizerDetails, publish, registerRunner, setDistances } from "./fixtures";

type Notif = { id: number; channel: string; template: string; status: string; subject: string; text: string };
const runJobs = () => fetch(`${baseUrl()}/api/v1/internal/jobs`, { method: "POST", headers: { "x-job-secret": "test-job-secret" } }).then((r) => r.json() as Promise<{ data: Record<string, number> }>);
const mine = (token: string) => api<{ data: { notifications: Notif[] } }>("GET", "/api/v1/me/notifications", undefined, bearer(token)).then((r) => r.body.data.notifications);

// LINE ปลอมผ่าน flow mock ของ ticket 03 แล้วสมัครด้วยอีเมลเพิ่มด้วย
async function runnerWithLineAndEmail(handle = "oat", email = "oat@example.com") {
  const start = await fetch(`${baseUrl()}/api/v1/auth/line/start?mode=login`, { redirect: "manual" });
  const state = new URL(start.headers.get("location")!).searchParams.get("state")!;
  const stateCookie = start.headers.get("set-cookie")!.split(";")[0];
  const cb = await fetch(`${baseUrl()}/api/v1/auth/line/callback?mock=1&code=${encodeURIComponent(`mock:U${handle}:${handle}`)}&state=${state}`, { redirect: "manual", headers: { cookie: stateCookie } });
  const pending = cb.headers.getSetCookie().find((c) => c.startsWith("rk_line_pending="))!.split(";")[0];
  const reg = await api<{ data: { token: string } }>("POST", "/api/v1/auth/email/register", { ...{ fullName: "โอ๊ต ทดสอบ", nickname: handle, birthDate: "1990-05-20", gender: "male", phone: "0812345678", province: "กรุงเทพมหานคร", consent: true }, handle, email, password: "correct-horse-battery" }, { headers: { cookie: pending } });
  return reg.body.data.token;
}

async function paidRace() {
  const org = await registerRunner({ email: "org@example.com", handle: "organizer" });
  const t = org.body.data.token;
  const created = await createRace(t);
  const id = created.body.data.event.id;
  await setDistances(t, id, [{ label: "5K", distanceM: 5000, price: 500, quota: 10 }]);
  await api("PATCH", `/api/v1/events/${id}`, { organizerDetails }, bearer(t));
  await api("POST", `/api/v1/events/${id}/publish`, undefined, bearer(t));
  const admin = await registerRunner({ email: "admin@example.com", handle: "admin" });
  await testDb().query(`update runners set is_admin = true where handle = 'admin'`);
  await api("POST", `/api/v1/admin/events/${id}/approve`, {}, bearer(admin.body.data.token));
  const ds = await api<{ data: { distances: { id: number }[] } }>("GET", `/api/v1/events/${id}/distances`);
  return { id, orgToken: t, d: ds.body.data.distances[0].id };
}

describe("แจ้งเตือน", () => {
  beforeEach(resetDb);

  it("สมัคร Race เก็บเงิน → คิว registration_pending ทั้ง LINE และอีเมล มียอด/บัญชี; worker ส่งแล้วเป็น sent", async () => {
    const r = await paidRace();
    const t = await runnerWithLineAndEmail();
    await api("POST", `/api/v1/events/${r.id}/registrations`, { distanceId: r.d }, bearer(t));
    let list = await mine(t);
    expect(list.map((n) => [n.channel, n.template, n.status]).sort()).toEqual([
      ["email", "registration_pending", "queued"],
      ["line", "registration_pending", "queued"],
    ]);
    expect(list[0].text).toContain("500 บาท");
    expect(list[0].text).toContain("1234567890");
    const jobs = await runJobs();
    expect(jobs.data.sent).toBe(2);
    list = await mine(t);
    expect(list.every((n) => n.status === "sent")).toBe(true);
  });

  it("สลิปผ่าน → registration_confirmed พร้อม BIB; ไม่ผ่าน → slip_rejected พร้อมเหตุผล", async () => {
    const r = await paidRace();
    const t = await runnerWithLineAndEmail();
    const reg = await api<{ data: { registration: { id: number } } }>("POST", `/api/v1/events/${r.id}/registrations`, { distanceId: r.d }, bearer(t));
    const id = reg.body.data.registration.id;
    await testDb().query(`update registrations set status = 'pending_review' where id = $1`, [id]);
    await api("POST", `/api/v1/registrations/${id}/review`, { outcome: "reject", note: "ยอดไม่ตรง" }, bearer(r.orgToken));
    let list = await mine(t);
    expect(list.find((n) => n.template === "slip_rejected")?.text).toContain("ยอดไม่ตรง");
    await testDb().query(`update registrations set status = 'pending_review' where id = $1`, [id]);
    await api("POST", `/api/v1/registrations/${id}/review`, { outcome: "confirm" }, bearer(r.orgToken));
    list = await mine(t);
    expect(list.find((n) => n.template === "registration_confirmed")?.subject).toContain("BIB");
  });

  it("ใกล้หมดเวลาชำระ → job enqueue payment_expiring ครั้งเดียว; เตือนก่อนวันงาน 1 วัน", async () => {
    const r = await paidRace();
    const t = await runnerWithLineAndEmail();
    const reg = await api<{ data: { registration: { id: number } } }>("POST", `/api/v1/events/${r.id}/registrations`, { distanceId: r.d }, bearer(t));
    await testDb().query(`update registrations set expires_at = now() + interval '2 hours' where id = $1`, [reg.body.data.registration.id]);
    await runJobs();
    await runJobs();
    let list = await mine(t);
    expect(list.filter((n) => n.template === "payment_expiring")).toHaveLength(2); // line + email ครั้งเดียว

    // งานพรุ่งนี้: Meetup เริ่มใน 24 ชม.
    const org = await registerRunner({ email: "org2@example.com", handle: "organizer2" });
    const soon = new Date(Date.now() + 24 * 3_600_000);
    const mu = await createMeetup(org.body.data.token, { startsAt: soon.toISOString(), registrationClosesAt: new Date(soon.getTime() - 60_000).toISOString() });
    await publish(org.body.data.token, mu.body.data.event.id);
    await api("POST", `/api/v1/events/${mu.body.data.event.id}/registrations`, {}, bearer(t));
    await runJobs();
    list = await mine(t);
    expect(list.filter((n) => n.template === "event_reminder")).toHaveLength(2);
    expect(list.filter((n) => n.template === "meetup_joined")).toHaveLength(2);
  });

  it("ปิดรับอีเมลแล้ว: เตือนทั่วไปไม่ส่งอีเมล แต่เรื่องชำระเงินยังส่ง", async () => {
    const r = await paidRace();
    const t = await runnerWithLineAndEmail();
    await api("PATCH", "/api/v1/me", { notifyEmail: false }, bearer(t));
    await api("POST", `/api/v1/events/${r.id}/registrations`, { distanceId: r.d }, bearer(t));
    const list = await mine(t);
    expect(list.filter((n) => n.channel === "email")).toHaveLength(1); // registration_pending ยังส่ง (เรื่องเงิน)
    const org = await registerRunner({ email: "org2@example.com", handle: "organizer2" });
    const mu = await createMeetup(org.body.data.token);
    await publish(org.body.data.token, mu.body.data.event.id);
    await api("POST", `/api/v1/events/${mu.body.data.event.id}/registrations`, {}, bearer(t));
    const after = await mine(t);
    expect(after.filter((n) => n.template === "meetup_joined").map((n) => n.channel)).toEqual(["line"]);
  });
});
