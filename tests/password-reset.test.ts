import { beforeEach, describe, expect, it } from "vitest";
import { api, baseUrl, resetDb } from "./helpers";
import { bearer, registerRunner, validRegistration } from "./fixtures";

type Forgot = { data: { sent: boolean; channels: string[]; debugToken?: string } };

describe("ลืมรหัสผ่าน", () => {
  beforeEach(resetDb);

  it("ขอลิงก์ → ตั้งรหัสใหม่ได้ → รหัสเก่าใช้ไม่ได้ session เก่าหลุด → token ใช้ซ้ำไม่ได้", async () => {
    const me = await registerRunner();
    const oldToken = me.body.data.token;

    const f = await api<Forgot>("POST", "/api/v1/auth/password/forgot", { email: validRegistration.email });
    expect(f.status).toBe(200);
    expect(f.body.data.sent).toBe(true);
    expect(f.body.data.channels).toContain("email"); // NOTIFY_MOCK = ส่งสำเร็จเสมอ
    const token = f.body.data.debugToken!;
    expect(token).toBeTruthy();

    const r = await api("POST", "/api/v1/auth/password/reset", { token, password: "new-password-123" });
    expect(r.status).toBe(200);

    expect((await api("GET", "/api/v1/me", undefined, bearer(oldToken))).status).toBe(401);
    expect((await api("POST", "/api/v1/auth/email/login", { email: validRegistration.email, password: validRegistration.password })).status).toBe(401);
    expect((await api("POST", "/api/v1/auth/email/login", { email: validRegistration.email, password: "new-password-123" })).status).toBe(200);

    const again = await api<{ error: { code: string } }>("POST", "/api/v1/auth/password/reset", { token, password: "another-pass-456" });
    expect(again.status).toBe(400);
    expect(again.body.error.code).toBe("reset_invalid");
  });

  it("อีเมลที่ไม่มีบัญชี → ตอบ sent เหมือนกัน แต่ไม่มี token; token มั่ว → 400; รหัสสั้น → 400", async () => {
    const f = await api<Forgot>("POST", "/api/v1/auth/password/forgot", { email: "nobody@example.com" });
    expect(f.status).toBe(200);
    expect(f.body.data.debugToken).toBeUndefined();
    expect((await api("POST", "/api/v1/auth/password/reset", { token: "not-a-real-token", password: "new-password-123" })).status).toBe(400);
    const me = await registerRunner();
    void me;
    const ok = await api<Forgot>("POST", "/api/v1/auth/password/forgot", { email: validRegistration.email });
    expect((await api("POST", "/api/v1/auth/password/reset", { token: ok.body.data.debugToken, password: "short" })).status).toBe(400);
  });
});

describe("LIFF login", () => {
  beforeEach(resetDb);

  it("id_token ของ LINE ที่มีบัญชี → session; ยังไม่มีบัญชี → cookie รอสมัคร", async () => {
    // สมัครผ่าน LINE ก่อน (ใช้ flow mock callback)
    const start = await fetch(`${baseUrl()}/api/v1/auth/line/start?mode=login`, { redirect: "manual" });
    const state = new URL(start.headers.get("location")!).searchParams.get("state")!;
    const stateCookie = start.headers.get("set-cookie")!.split(";")[0];
    const cb = await fetch(`${baseUrl()}/api/v1/auth/line/callback?mock=1&code=${encodeURIComponent("mock:U900:โอ๊ต")}&state=${state}`, { redirect: "manual", headers: { cookie: stateCookie } });
    const pending = cb.headers.getSetCookie().find((c) => c.startsWith("rk_line_pending="))!.split(";")[0];
    const { email: _e, password: _p, ...noCreds } = validRegistration;
    await api("POST", "/api/v1/auth/email/register", noCreds, { headers: { cookie: pending } });

    const res = await fetch(`${baseUrl()}/api/v1/auth/line/liff`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ idToken: "mock:U900:โอ๊ต" }) });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { data: { loggedIn: boolean; next: string } };
    expect(body.data.loggedIn).toBe(true);
    const session = res.headers.getSetCookie().find((c) => c.startsWith("rk_session="))!.split(";")[0];
    const me = await api<{ data: { runner: { handle: string } } }>("GET", "/api/v1/me", undefined, { headers: { cookie: session } });
    expect(me.body.data.runner.handle).toBe("oat");

    const unknown = await fetch(`${baseUrl()}/api/v1/auth/line/liff`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ idToken: "mock:U901:ใหม่" }) });
    const ub = (await unknown.json()) as { data: { loggedIn: boolean; next: string } };
    expect(ub.data.loggedIn).toBe(false);
    expect(ub.data.next).toContain("/register?via=line");
    expect(unknown.headers.getSetCookie().some((c) => c.startsWith("rk_line_pending="))).toBe(true);
  });
});
