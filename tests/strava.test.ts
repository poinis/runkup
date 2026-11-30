import { beforeEach, describe, expect, it } from "vitest";
import { api, baseUrl, resetDb } from "./helpers";
import { bearer, registerRunner } from "./fixtures";

// จำลอง Strava (harness ตั้ง STRAVA_MOCK=1, STRAVA_WEBHOOK_SYNC=1): mock มี 3 กิจกรรม — Run สาธารณะ, Ride (ข้าม), Run ส่วนตัว
type Act = { id: number; title: string; source: string; visibility: string; distanceM: number; hasTrack: boolean; device: string | null };

async function linkStrava(token: string) {
  const session = `rk_session=${token}`;
  const start = await fetch(`${baseUrl()}/api/v1/auth/strava/start`, { redirect: "manual", headers: { cookie: session } });
  expect(start.status).toBe(302);
  const loc = new URL(start.headers.get("location")!);
  const stateCookie = start.headers.get("set-cookie")!.split(";")[0];
  const cb = await fetch(`${baseUrl()}${loc.pathname}${loc.search}`, { redirect: "manual", headers: { cookie: `${stateCookie}; ${session}` } });
  return { status: cb.status, location: cb.headers.get("location") ?? "" };
}

describe("Strava sync", () => {
  beforeEach(resetDb);

  it("เชื่อม Strava → นำเข้าเฉพาะวิ่ง/เดิน 30 วันย้อนหลัง (ข้าม Ride) เคารพ private; ซิงก์ซ้ำไม่ซ้ำ; ถอดได้", async () => {
    const me = await registerRunner();
    const t = me.body.data.token;
    const cb = await linkStrava(t);
    expect(cb.status).toBe(302);
    expect(cb.location).toContain("strava=linked");
    expect(cb.location).toContain("imported=2");

    const st = await api<{ data: { strava: { linked: boolean; athleteId?: string } } }>("GET", "/api/v1/me/strava", undefined, bearer(t));
    expect(st.body.data.strava.linked).toBe(true);
    expect(st.body.data.strava.athleteId).toBe("900001");

    const mine = await api<{ data: { activities: Act[] } }>("GET", "/api/v1/me/activities", undefined, bearer(t));
    const acts = mine.body.data.activities;
    expect(acts.map((a) => a.title).sort()).toEqual(["Long Run", "Morning Run"]);
    expect(acts.every((a) => a.source === "strava" && a.hasTrack)).toBe(true);
    expect(acts.find((a) => a.title === "Long Run")!.visibility).toBe("private");
    expect(acts.find((a) => a.title === "Morning Run")!.device).toBe("Garmin Forerunner 255");

    const sync = await api<{ data: { imported: number; skipped: number } }>("POST", "/api/v1/me/strava", undefined, bearer(t));
    expect(sync.body.data.imported).toBe(0);
    expect((await api<{ data: { activities: Act[] } }>("GET", "/api/v1/me/activities", undefined, bearer(t))).body.data.activities.length).toBe(2);

    const un = await api<{ data: { strava: { linked: boolean } } }>("DELETE", "/api/v1/me/strava", undefined, bearer(t));
    expect(un.body.data.strava.linked).toBe(false);
    // กิจกรรมที่นำเข้าแล้วยังอยู่
    expect((await api<{ data: { activities: Act[] } }>("GET", "/api/v1/me/activities", undefined, bearer(t))).body.data.activities.length).toBe(2);
  });

  it("webhook: verify challenge, create → นำเข้า, update → เปลี่ยนชื่อ, delete → ลบ, athlete deauthorize → ถอด", async () => {
    const me = await registerRunner();
    const t = me.body.data.token;
    await linkStrava(t);
    // ลบของที่นำเข้าตอน link เพื่อทดสอบ create ผ่าน webhook
    const first = (await api<{ data: { activities: Act[] } }>("GET", "/api/v1/me/activities", undefined, bearer(t))).body.data.activities;
    for (const a of first) await api("DELETE", `/api/v1/activities/${a.id}`, undefined, bearer(t));

    const verify = await fetch(`${baseUrl()}/api/v1/webhooks/strava?hub.mode=subscribe&hub.verify_token=runkup-test&hub.challenge=abc123`);
    expect(verify.status).toBe(200);
    expect(((await verify.json()) as { "hub.challenge": string })["hub.challenge"]).toBe("abc123");
    expect((await fetch(`${baseUrl()}/api/v1/webhooks/strava?hub.mode=subscribe&hub.verify_token=wrong&hub.challenge=x`)).status).toBe(403);

    const ev = (body: object) => api<{ data: { result: string } }>("POST", "/api/v1/webhooks/strava", body);
    expect((await ev({ object_type: "activity", aspect_type: "create", object_id: 7001, owner_id: 900001 })).body.data.result).toBe("imported");
    expect((await ev({ object_type: "activity", aspect_type: "create", object_id: 7001, owner_id: 900001 })).body.data.result).toBe("skipped");
    expect((await ev({ object_type: "activity", aspect_type: "create", object_id: 7002, owner_id: 900001 })).body.data.result).toBe("skipped"); // Ride
    expect((await ev({ object_type: "activity", aspect_type: "create", object_id: 7001, owner_id: 123 })).body.data.result).toBe("no-link");

    await ev({ object_type: "activity", aspect_type: "update", object_id: 7001, owner_id: 900001, updates: { title: "วิ่งเช้าใหม่" } });
    let acts = (await api<{ data: { activities: Act[] } }>("GET", "/api/v1/me/activities", undefined, bearer(t))).body.data.activities;
    expect(acts.map((a) => a.title)).toEqual(["วิ่งเช้าใหม่"]);

    await ev({ object_type: "activity", aspect_type: "delete", object_id: 7001, owner_id: 900001 });
    acts = (await api<{ data: { activities: Act[] } }>("GET", "/api/v1/me/activities", undefined, bearer(t))).body.data.activities;
    expect(acts.length).toBe(0);

    expect((await ev({ object_type: "athlete", aspect_type: "update", object_id: 900001, owner_id: 900001, updates: { authorized: "false" } })).body.data.result).toBe("unlinked");
    expect((await api<{ data: { strava: { linked: boolean } } }>("GET", "/api/v1/me/strava", undefined, bearer(t))).body.data.strava.linked).toBe(false);
  });

  it("Strava เดียวกันผูกกับคนอื่นไม่ได้; ไม่ล็อกอินเริ่มไม่ได้", async () => {
    const a = await registerRunner();
    const b = await registerRunner({ email: "b@example.com", handle: "bee" });
    await linkStrava(a.body.data.token);
    const cb = await linkStrava(b.body.data.token);
    expect(cb.location).toContain("strava_error=taken");
    expect((await fetch(`${baseUrl()}/api/v1/auth/strava/start`, { redirect: "manual" })).status).toBe(401);
  });
});
