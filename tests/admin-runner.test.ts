import { beforeEach, describe, expect, it } from "vitest";
import { api, baseUrl, resetDb, testDb } from "./helpers";
import { bearer, registerRunner, validRegistration } from "./fixtures";

// LINE_MOCK=1: login ด้วย code "mock:<userId>:<ชื่อ>" · Messaging API profile คืน "LINE <userId>"
async function lineSignup(userId: string, name: string) {
  const start = await fetch(`${baseUrl()}/api/v1/auth/line/start?mode=login`, { redirect: "manual" });
  const state = new URL(start.headers.get("location")!).searchParams.get("state")!;
  const stateCookie = start.headers.get("set-cookie")!.split(";")[0];
  const cb = await fetch(`${baseUrl()}/api/v1/auth/line/callback?mock=1&code=${encodeURIComponent(`mock:${userId}:${name}`)}&state=${state}`, { redirect: "manual", headers: { cookie: stateCookie } });
  const pending = cb.headers.getSetCookie().find((c) => c.startsWith("rk_line_pending="))!.split(";")[0];
  const { email: _e, password: _p, ...rest } = validRegistration;
  const reg = await api<{ data: { runner: { runnerId: string } } }>("POST", "/api/v1/auth/email/register", { ...rest, handle: "lineuser" }, { headers: { cookie: pending } });
  return reg.body.data.runner.runnerId;
}

describe("Admin — รายละเอียดนักวิ่ง + ข้อมูล LINE", () => {
  beforeEach(resetDb);

  it("เก็บโปรไฟล์ LINE ตอนสมัคร; แอดมินดึงข้อมูลล่าสุดได้; หน้า admin เฉพาะแอดมิน และบันทึกการเปิดดู", async () => {
    const at = (await registerRunner({ email: "admin@example.com", handle: "admin" })).body.data.token;
    await testDb().query(`update runners set is_admin = true where handle = 'admin'`);
    const rk = await lineSignup("U777", "สมใจ");

    const id1 = await testDb().query(`select profile, profile_at from auth_identities where provider = 'line' and provider_id = 'U777'`);
    expect(id1.rows[0].profile).toMatchObject({ displayName: "สมใจ" });
    expect(id1.rows[0].profile_at).not.toBeNull();

    const other = (await registerRunner({ email: "x@example.com", handle: "outsider" })).body.data.token;
    expect((await api("POST", `/api/v1/admin/runners/${rk}/line-refresh`, {}, bearer(other))).status).toBe(403);
    expect((await api("POST", `/api/v1/admin/runners/${rk}/line-refresh`, {}, bearer(at))).status).toBe(200);
    const id2 = await testDb().query(`select profile from auth_identities where provider = 'line' and provider_id = 'U777'`);
    expect(id2.rows[0].profile).toMatchObject({ displayName: "LINE U777", statusMessage: "mock", language: "th", friend: true });

    const sync = await api<{ data: { total: number; friends: number } }>("POST", "/api/v1/admin/line-sync", {}, bearer(at));
    expect(sync.body.data).toEqual({ total: 1, friends: 1 });

    // หน้า admin: แอดมินเห็นชื่อ LINE · คนอื่นไม่เจอ · การเปิดดูถูกบันทึก
    const page = await fetch(`${baseUrl()}/admin/runners/${rk}`, { headers: { cookie: `rk_session=${at}` } });
    expect(page.status).toBe(200);
    expect(await page.text()).toContain("LINE U777");
    expect((await fetch(`${baseUrl()}/admin/runners/${rk}`, { headers: { cookie: `rk_session=${other}` } })).status).toBe(404);
    const log = await testDb().query(`select count(*)::int n from admin_actions where action = 'view_runner'`);
    expect(log.rows[0].n).toBe(1);
  });
});
