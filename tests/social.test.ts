import { beforeEach, describe, expect, it } from "vitest";
import { api, resetDb } from "./helpers";
import { bearer, registerRunner } from "./fixtures";

type Social = { followers: number; following: number; isFollowing: boolean; isSelf: boolean };
type Act = { id: number; title: string; kudosCount: number; hasKudoed: boolean };

async function activity(token: string, title: string, visibility: "public" | "private" = "public") {
  const r = await api<{ data: { activity: { id: number } } }>(
    "POST",
    "/api/v1/me/activities",
    { title, startedAt: new Date().toISOString(), distanceM: 5000, movingTimeSec: 1500, visibility },
    bearer(token),
  );
  return r.body.data.activity.id;
}

describe("ติดตาม / ปรบมือ / ฟีด", () => {
  beforeEach(resetDb);

  it("ติดตาม-เลิกติดตาม นับถูก ปรากฏในโปรไฟล์ ติดตามตัวเองไม่ได้", async () => {
    const a = await registerRunner();
    const b = await registerRunner({ email: "b@example.com", handle: "bee" });
    const ta = a.body.data.token;

    const f = await api<{ data: { following: boolean; counts: { followers: number } } }>("POST", "/api/v1/runners/bee/follow", undefined, bearer(ta));
    expect(f.status).toBe(200);
    expect(f.body.data.counts.followers).toBe(1);
    // ซ้ำไม่นับเพิ่ม
    await api("POST", "/api/v1/runners/bee/follow", undefined, bearer(ta));

    const prof = await api<{ data: { social: Social } }>("GET", "/api/v1/runners/bee", undefined, bearer(ta));
    expect(prof.body.data.social).toEqual({ followers: 1, following: 0, isFollowing: true, isSelf: false });
    const mine = await api<{ data: { social: Social } }>("GET", "/api/v1/runners/oat", undefined, bearer(ta));
    expect(mine.body.data.social.following).toBe(1);
    expect(mine.body.data.social.isSelf).toBe(true);

    const list = await api<{ data: { runners: { handle: string }[] } }>("GET", "/api/v1/runners/bee/followers");
    expect(list.body.data.runners.map((r) => r.handle)).toEqual(["oat"]);

    expect((await api("POST", "/api/v1/runners/oat/follow", undefined, bearer(ta))).status).toBe(400);
    expect((await api("POST", "/api/v1/runners/bee/follow")).status).toBe(401);

    const un = await api<{ data: { counts: { followers: number } } }>("DELETE", "/api/v1/runners/bee/follow", undefined, bearer(ta));
    expect(un.body.data.counts.followers).toBe(0);
    void b;
  });

  it("ปรบมือครั้งเดียวต่อคน ถอนได้ นับรวมในรายการ; ปรบมือกิจกรรม private ของคนอื่นไม่ได้", async () => {
    const a = await registerRunner();
    const b = await registerRunner({ email: "b@example.com", handle: "bee" });
    const ta = a.body.data.token;
    const tb = b.body.data.token;
    const pub = await activity(tb, "วิ่งเช้า");
    const priv = await activity(tb, "ลับ", "private");

    const k1 = await api<{ data: { kudosCount: number; hasKudoed: boolean } }>("POST", `/api/v1/activities/${pub}/kudos`, undefined, bearer(ta));
    expect(k1.body.data).toMatchObject({ kudosCount: 1, hasKudoed: true });
    await api("POST", `/api/v1/activities/${pub}/kudos`, undefined, bearer(ta));
    const again = await api<{ data: { kudosCount: number } }>("POST", `/api/v1/activities/${pub}/kudos`, undefined, bearer(tb));
    expect(again.body.data.kudosCount).toBe(2);

    const det = await api<{ data: { activity: Act } }>("GET", `/api/v1/activities/${pub}`, undefined, bearer(ta));
    expect(det.body.data.activity.kudosCount).toBe(2);
    expect(det.body.data.activity.hasKudoed).toBe(true);
    const who = await api<{ data: { runners: { handle: string }[] } }>("GET", `/api/v1/activities/${pub}/kudos`);
    expect(who.body.data.runners.map((r) => r.handle).sort()).toEqual(["bee", "oat"]);

    expect((await api("POST", `/api/v1/activities/${priv}/kudos`, undefined, bearer(ta))).status).toBe(404);

    const rm = await api<{ data: { kudosCount: number; hasKudoed: boolean } }>("DELETE", `/api/v1/activities/${pub}/kudos`, undefined, bearer(ta));
    expect(rm.body.data).toMatchObject({ kudosCount: 1, hasKudoed: false });
  });

  it("ฟีด: เห็นของตัวเอง + public ของคนที่ติดตาม; ไม่เห็น private ของคนอื่นและคนที่ไม่ได้ติดตาม", async () => {
    const a = await registerRunner();
    const b = await registerRunner({ email: "b@example.com", handle: "bee" });
    const c = await registerRunner({ email: "c@example.com", handle: "cee" });
    const ta = a.body.data.token;
    await activity(ta, "ของฉัน", "private");
    await activity(b.body.data.token, "บีวิ่ง");
    await activity(b.body.data.token, "บีลับ", "private");
    await activity(c.body.data.token, "ซีวิ่ง");
    await api("POST", "/api/v1/runners/bee/follow", undefined, bearer(ta));

    const f = await api<{ data: { items: { activity: Act; runner: { handle: string } }[] } }>("GET", "/api/v1/me/feed", undefined, bearer(ta));
    const titles = f.body.data.items.map((i) => i.activity.title).sort();
    expect(titles).toEqual(["บีวิ่ง", "ของฉัน"].sort());
    expect(f.body.data.items.every((i) => typeof i.activity.kudosCount === "number")).toBe(true);
  });
});
