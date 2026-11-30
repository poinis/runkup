import { beforeEach, describe, expect, it } from "vitest";
import { api, baseUrl, resetDb } from "./helpers";
import { bearer, registerRunner, validRegistration } from "./fixtures";

// จำลอง flow Google (harness ตั้ง GOOGLE_MOCK=1): start → callback ด้วย code "mock:<sub>:<name>:<email>"
async function googleStart(mode: "login" | "link", cookie?: string) {
  const res = await fetch(`${baseUrl()}/api/v1/auth/google/start?mode=${mode}`, { redirect: "manual", headers: cookie ? { cookie } : {} });
  expect(res.status).toBe(302);
  const state = new URL(res.headers.get("location")!).searchParams.get("state")!;
  const stateCookie = res.headers.get("set-cookie")!.split(";")[0];
  return { state, stateCookie };
}

async function googleCallback(sub: string, name: string, email: string, state: string, cookies: string[]) {
  const res = await fetch(`${baseUrl()}/api/v1/auth/google/callback?mock=1&code=${encodeURIComponent(`mock:${sub}:${name}:${email}`)}&state=${state}`, {
    redirect: "manual",
    headers: { cookie: cookies.join("; ") },
  });
  return { status: res.status, location: res.headers.get("location") ?? "", setCookies: res.headers.getSetCookie() };
}

const cookieOf = (setCookies: string[], name: string) => setCookies.find((c) => c.startsWith(`${name}=`))?.split(";")[0];

describe("Google Sign-In", () => {
  beforeEach(resetDb);

  it("Google ใหม่ → หน้าสมัครพร้อม cookie โปรไฟล์ (มีอีเมล) → สมัครโดยไม่ต้องมีรหัสผ่าน → ผูก Google แล้ว", async () => {
    const { state, stateCookie } = await googleStart("login");
    const cb = await googleCallback("G001", "โอ๊ต", "oat@gmail.com", state, [stateCookie]);
    expect(cb.status).toBe(302);
    expect(cb.location).toContain("/register?via=google");
    const pending = cookieOf(cb.setCookies, "rk_google_pending")!;
    expect(pending).toBeTruthy();

    const pend = await api<{ data: { pending: { displayName: string; email: string | null } } }>("GET", "/api/v1/auth/google/pending", undefined, { headers: { cookie: pending } });
    expect(pend.body.data.pending.displayName).toBe("โอ๊ต");
    expect(pend.body.data.pending.email).toBe("oat@gmail.com");

    const { email: _e, password: _p, ...noCreds } = validRegistration;
    const reg = await api<{ data: { runner: { runnerId: string }; token: string } }>("POST", "/api/v1/auth/email/register", noCreds, { headers: { cookie: pending } });
    expect(reg.status).toBe(201);
    const linked = await api<{ data: { linked: boolean } }>("GET", "/api/v1/me/google", undefined, bearer(reg.body.data.token));
    expect(linked.body.data.linked).toBe(true);

    // ถอดไม่ได้เพราะเป็นวิธีล็อกอินเดียว
    const un = await api<{ error: { code: string } }>("DELETE", "/api/v1/me/google", undefined, bearer(reg.body.data.token));
    expect(un.status).toBe(409);
  });

  it("Google ที่มีบัญชีแล้ว → ล็อกอินได้ session ทันที", async () => {
    const s1 = await googleStart("login");
    const cb1 = await googleCallback("G002", "บี", "bee@gmail.com", s1.state, [s1.stateCookie]);
    const pending = cookieOf(cb1.setCookies, "rk_google_pending")!;
    const { email: _e, password: _p, ...noCreds } = validRegistration;
    await api("POST", "/api/v1/auth/email/register", { ...noCreds, handle: "bee" }, { headers: { cookie: pending } });

    const s2 = await googleStart("login");
    const cb2 = await googleCallback("G002", "บี", "bee@gmail.com", s2.state, [s2.stateCookie]);
    expect(cb2.location).toContain("/me");
    const session = cookieOf(cb2.setCookies, "rk_session")!;
    const me = await api<{ data: { runner: { handle: string } } }>("GET", "/api/v1/me", undefined, { headers: { cookie: session } });
    expect(me.body.data.runner.handle).toBe("bee");
  });

  it("อีเมล Google ตรงกับบัญชีอีเมลเดิม → ผูกให้อัตโนมัติแล้วล็อกอิน; ถอด Google ได้เพราะยังมีรหัสผ่าน", async () => {
    const me = await registerRunner(); // oat@example.com
    const s = await googleStart("login");
    const cb = await googleCallback("G003", "Oat", "oat@example.com", s.state, [s.stateCookie]);
    expect(cb.location).toContain("/me");
    const session = cookieOf(cb.setCookies, "rk_session")!;
    const who = await api<{ data: { runner: { handle: string } } }>("GET", "/api/v1/me", undefined, { headers: { cookie: session } });
    expect(who.body.data.runner.handle).toBe("oat");

    const linked = await api<{ data: { linked: boolean } }>("GET", "/api/v1/me/google", undefined, bearer(me.body.data.token));
    expect(linked.body.data.linked).toBe(true);
    const un = await api<{ data: { linked: boolean } }>("DELETE", "/api/v1/me/google", undefined, bearer(me.body.data.token));
    expect(un.status).toBe(200);
    expect(un.body.data.linked).toBe(false);
  });

  it("โหมด link: ผูก Google กับบัญชีที่ล็อกอินอยู่; Google เดียวกันผูกซ้ำกับคนอื่น → google_taken", async () => {
    const a = await registerRunner();
    const b = await registerRunner({ email: "b@example.com", handle: "bee" });
    const sessionA = `rk_session=${a.body.data.token}`;
    const s1 = await googleStart("link", sessionA);
    const cb1 = await googleCallback("G004", "A", "a@gmail.com", s1.state, [s1.stateCookie, sessionA]);
    expect(cb1.location).toContain("/me");
    expect((await api<{ data: { linked: boolean } }>("GET", "/api/v1/me/google", undefined, bearer(a.body.data.token))).body.data.linked).toBe(true);

    const sessionB = `rk_session=${b.body.data.token}`;
    const s2 = await googleStart("link", sessionB);
    const cb2 = await googleCallback("G004", "A", "a@gmail.com", s2.state, [s2.stateCookie, sessionB]);
    expect(cb2.location).toContain("error=google_taken");
  });

  it("state ไม่ตรง → google_state", async () => {
    const { stateCookie } = await googleStart("login");
    const cb = await googleCallback("G005", "x", "x@gmail.com", "wrong", [stateCookie]);
    expect(cb.location).toContain("error=google_state");
  });
});
