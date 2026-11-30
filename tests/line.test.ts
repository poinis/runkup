import { beforeEach, describe, expect, it } from "vitest";
import { api, baseUrl, resetDb } from "./helpers";
import { bearer, registerRunner, validRegistration } from "./fixtures";

// จำลอง flow LINE (harness ตั้ง LINE_MOCK=1): start → callback ด้วย code "mock:<userId>:<name>"
async function lineStart(mode: "login" | "link", cookie?: string) {
  const res = await fetch(`${baseUrl()}/api/v1/auth/line/start?mode=${mode}`, { redirect: "manual", headers: cookie ? { cookie } : {} });
  expect(res.status).toBe(302);
  const location = res.headers.get("location")!;
  const state = new URL(location).searchParams.get("state")!;
  const stateCookie = res.headers.get("set-cookie")!.split(";")[0];
  return { state, stateCookie };
}

async function lineCallback(userId: string, name: string, state: string, cookies: string[]) {
  const res = await fetch(`${baseUrl()}/api/v1/auth/line/callback?mock=1&code=${encodeURIComponent(`mock:${userId}:${name}`)}&state=${state}`, {
    redirect: "manual",
    headers: { cookie: cookies.join("; ") },
  });
  const setCookies = res.headers.getSetCookie();
  return { status: res.status, location: res.headers.get("location") ?? "", setCookies };
}

const cookieOf = (setCookies: string[], name: string) => setCookies.find((c) => c.startsWith(`${name}=`))?.split(";")[0];

describe("LINE Login", () => {
  beforeEach(resetDb);

  it("LINE ใหม่ → ส่งไปหน้าสมัครพร้อม cookie โปรไฟล์ → สมัครโดยไม่ต้องมีรหัสผ่าน → ได้ Runner ID", async () => {
    const { state, stateCookie } = await lineStart("login");
    const cb = await lineCallback("U001", "โอ๊ต", state, [stateCookie]);
    expect(cb.status).toBe(302);
    expect(cb.location).toContain("/register?via=line");
    const pending = cookieOf(cb.setCookies, "rk_line_pending")!;
    expect(pending).toBeTruthy();

    const pend = await api<{ data: { pending: { displayName: string } } }>("GET", "/api/v1/auth/line/pending", undefined, { headers: { cookie: pending } });
    expect(pend.body.data.pending.displayName).toBe("โอ๊ต");

    const { email: _e, password: _p, ...noCreds } = validRegistration;
    const reg = await api<{ data: { runner: { runnerId: string }; token: string } }>("POST", "/api/v1/auth/email/register", noCreds, {
      headers: { cookie: pending },
    });
    expect(reg.status).toBe(201);
    expect(reg.body.data.runner.runnerId).toMatch(/^RK-\d{6}$/);

    const linked = await api<{ data: { linked: boolean } }>("GET", "/api/v1/me/line", undefined, bearer(reg.body.data.token));
    expect(linked.body.data.linked).toBe(true);
  });

  it("LINE ที่มีบัญชีแล้ว → ล็อกอินได้ session ทันที", async () => {
    const s1 = await lineStart("login");
    const cb1 = await lineCallback("U002", "บี", s1.state, [s1.stateCookie]);
    const pending = cookieOf(cb1.setCookies, "rk_line_pending")!;
    const { email: _e, password: _p, ...noCreds } = validRegistration;
    await api("POST", "/api/v1/auth/email/register", { ...noCreds, handle: "bee" }, { headers: { cookie: pending } });

    const s2 = await lineStart("login");
    const cb2 = await lineCallback("U002", "บี", s2.state, [s2.stateCookie]);
    expect(cb2.location).toContain("/me");
    const session = cookieOf(cb2.setCookies, "rk_session")!;
    const me = await api<{ data: { runner: { handle: string } } }>("GET", "/api/v1/me", undefined, { headers: { cookie: session } });
    expect(me.status).toBe(200);
    expect(me.body.data.runner.handle).toBe("bee");
  });

  it("สมัครด้วยอีเมลโดยไม่มี LINE ยังต้องมีรหัสผ่าน", async () => {
    const { password: _p, ...noPassword } = validRegistration;
    const res = await api<{ error: { code: string } }>("POST", "/api/v1/auth/email/register", noPassword);
    expect(res.status).toBe(400);
  });

  it("ผูก LINE กับบัญชีอีเมลที่ล็อกอินอยู่ และถอดได้", async () => {
    const { body } = await registerRunner();
    const session = `rk_session=${body.data.token}`;
    const s = await lineStart("link", session);
    const cb = await lineCallback("U003", "โอ๊ต", s.state, [s.stateCookie, session]);
    expect(cb.location).toContain("/me");
    const linked = await api<{ data: { linked: boolean } }>("GET", "/api/v1/me/line", undefined, bearer(body.data.token));
    expect(linked.body.data.linked).toBe(true);

    const un = await api<{ data: { linked: boolean } }>("DELETE", "/api/v1/me/line", undefined, bearer(body.data.token));
    expect(un.status).toBe(200);
    expect(un.body.data.linked).toBe(false);
  });

  it("LINE เดียวผูกสองบัญชีไม่ได้", async () => {
    const a = await registerRunner();
    const b = await registerRunner({ email: "b@example.com", handle: "bee" });
    const sa = await lineStart("link", `rk_session=${a.body.data.token}`);
    await lineCallback("U004", "x", sa.state, [sa.stateCookie, `rk_session=${a.body.data.token}`]);
    const sb = await lineStart("link", `rk_session=${b.body.data.token}`);
    const cb = await lineCallback("U004", "x", sb.state, [sb.stateCookie, `rk_session=${b.body.data.token}`]);
    expect(cb.location).toContain("error=line_taken");
  });

  it("state ไม่ตรง → ปฏิเสธ", async () => {
    const { stateCookie } = await lineStart("login");
    const cb = await lineCallback("U005", "x", "wrong", [stateCookie]);
    expect(cb.location).toContain("error=line_state");
  });

  it("ถอด LINE ไม่ได้ถ้าเป็นวิธีล็อกอินเดียว", async () => {
    const s = await lineStart("login");
    const cb = await lineCallback("U006", "ซี", s.state, [s.stateCookie]);
    const pending = cookieOf(cb.setCookies, "rk_line_pending")!;
    const { email: _e, password: _p, ...noCreds } = validRegistration;
    const reg = await api<{ data: { token: string } }>("POST", "/api/v1/auth/email/register", { ...noCreds, handle: "cee" }, { headers: { cookie: pending } });
    const un = await api<{ error: { code: string } }>("DELETE", "/api/v1/me/line", undefined, bearer(reg.body.data.token));
    expect(un.status).toBe(409);
    expect(un.body.error.code).toBe("last_login_method");
  });
});
