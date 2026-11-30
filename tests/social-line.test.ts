import { beforeEach, describe, expect, it } from "vitest";
import { api, baseUrl, resetDb } from "./helpers";
import { bearer, registerRunner } from "./fixtures";

type Notif = { id: number; channel: string; template: string; status: string; text: string };
const runJobs = () =>
  fetch(`${baseUrl()}/api/v1/internal/jobs`, { method: "POST", headers: { "x-job-secret": "test-job-secret" } }).then((r) => r.json() as Promise<{ data: Record<string, number> }>);
const digests = (token: string) =>
  api<{ data: { notifications: Notif[] } }>("GET", "/api/v1/me/notifications", undefined, bearer(token)).then((r) => r.body.data.notifications.filter((n) => n.template === "social_digest"));

// นักวิ่งที่ผูก LINE (flow mock) + อีเมล
async function lineRunner(handle: string, email: string) {
  const start = await fetch(`${baseUrl()}/api/v1/auth/line/start?mode=login`, { redirect: "manual" });
  const state = new URL(start.headers.get("location")!).searchParams.get("state")!;
  const stateCookie = start.headers.get("set-cookie")!.split(";")[0];
  const cb = await fetch(`${baseUrl()}/api/v1/auth/line/callback?mock=1&code=${encodeURIComponent(`mock:U${handle}:${handle}`)}&state=${state}`, { redirect: "manual", headers: { cookie: stateCookie } });
  const pending = cb.headers.getSetCookie().find((c) => c.startsWith("rk_line_pending="))!.split(";")[0];
  const reg = await api<{ data: { token: string } }>(
    "POST",
    "/api/v1/auth/email/register",
    { fullName: "ทดสอบ ไลน์", nickname: handle, birthDate: "1990-05-20", gender: "male", phone: "0812345678", province: "กรุงเทพมหานคร", consent: true, handle, email, password: "correct-horse-battery" },
    { headers: { cookie: pending } },
  );
  return reg.body.data.token;
}

async function activity(token: string, title: string) {
  const r = await api<{ data: { activity: { id: number } } }>("POST", "/api/v1/me/activities", { title, startedAt: new Date().toISOString(), distanceM: 5000, movingTimeSec: 1500 }, bearer(token));
  return r.body.data.activity.id;
}

describe("สรุปโซเชียลทาง LINE", () => {
  beforeEach(resetDb);

  it("รวบ ติดตาม/ปรบมือ/ความเห็น เป็นข้อความ LINE เดียว ส่งแล้ว; รอบถัดไปภายใน 6 ชม. ไม่ส่งซ้ำ", async () => {
    const ta = await lineRunner("linea", "linea@example.com");
    const tb = (await registerRunner({ email: "b@example.com", handle: "bee", nickname: "บี" })).body.data.token;
    const tc = (await registerRunner({ email: "c@example.com", handle: "cee", nickname: "ซี" })).body.data.token;
    const act = await activity(ta, "วิ่งเช้า สวนลุม");

    await api("POST", "/api/v1/runners/linea/follow", undefined, bearer(tb));
    await api("POST", "/api/v1/runners/linea/follow", undefined, bearer(tc));
    await api("POST", `/api/v1/activities/${act}/kudos`, undefined, bearer(tb));
    await api("POST", `/api/v1/activities/${act}/kudos`, undefined, bearer(tc));
    await api("POST", `/api/v1/activities/${act}/comments`, { body: "สู้ๆ นะ" }, bearer(tc));

    const r1 = await runJobs();
    expect(r1.data.socialDigests).toBe(1);

    const list = await digests(ta);
    expect(list).toHaveLength(1);
    const d = list[0];
    expect(d.channel).toBe("line");
    expect(d.status).toBe("sent");
    expect(d.text).toContain("บี และอีก 1 คน เริ่มติดตามคุณ");
    expect(d.text).toContain("บี และอีก 1 คน ปรบมือให้ “วิ่งเช้า สวนลุม”");
    expect(d.text).toContain("ซี แสดงความเห็นใน “วิ่งเช้า สวนลุม”: “สู้ๆ นะ”");
    expect(d.text).toContain("/me/inbox");

    // คนปรบมือ/ติดตามไม่ได้ผูก LINE → ไม่มีข้อความสรุป
    expect(await digests(tb)).toEqual([]);

    // รายการใหม่ภายในรอบ 6 ชม. → ยังไม่ส่ง และยังค้างในกระดิ่ง
    const tdd = (await registerRunner({ email: "d@example.com", handle: "dee", nickname: "ดี" })).body.data.token;
    await api("POST", "/api/v1/runners/linea/follow", undefined, bearer(tdd));
    const r2 = await runJobs();
    expect(r2.data.socialDigests).toBe(0);
    expect(await digests(ta)).toHaveLength(1);
    const box = await api<{ data: { unread: number } }>("GET", "/api/v1/me/inbox", undefined, bearer(ta));
    expect(box.body.data.unread).toBe(6);
  });

  it("อ่านในกระดิ่งบนเว็บก่อนถึงรอบ → ไม่ส่ง LINE; ปิดรับใน /me → ไม่ส่ง", async () => {
    const ta = await lineRunner("linea", "linea@example.com");
    const tz = await lineRunner("linez", "linez@example.com");
    const tb = (await registerRunner({ email: "b@example.com", handle: "bee", nickname: "บี" })).body.data.token;

    // linea อ่านบนเว็บแล้ว
    await api("POST", "/api/v1/runners/linea/follow", undefined, bearer(tb));
    await api("POST", "/api/v1/me/inbox", undefined, bearer(ta));

    // linez ปิดรับสรุปทาง LINE
    const off = await api<{ data: { runner: { notifySocialLine: boolean } } }>("PATCH", "/api/v1/me", { notifySocialLine: false }, bearer(tz));
    expect(off.status).toBe(200);
    expect(off.body.data.runner.notifySocialLine).toBe(false);
    await api("POST", "/api/v1/runners/linez/follow", undefined, bearer(tb));

    const r = await runJobs();
    expect(r.data.socialDigests).toBe(0);
    expect(await digests(ta)).toEqual([]);
    expect(await digests(tz)).toEqual([]);

    // เปิดกลับ → รายการที่ยังไม่อ่านถูกส่งรอบถัดไป
    await api("PATCH", "/api/v1/me", { notifySocialLine: true }, bearer(tz));
    const r2 = await runJobs();
    expect(r2.data.socialDigests).toBe(1);
    expect((await digests(tz))[0].text).toContain("บี เริ่มติดตามคุณ");
  });
});
