import { beforeEach, describe, expect, it } from "vitest";
import { api, resetDb } from "./helpers";
import { bearer, createMeetup, createRace, organizerDetails, publish, registerRunner, setDistances } from "./fixtures";

type Comment = { id: number; body: string; runner: { handle: string } };
type InboxItem = { id: number; type: string; readAt: string | null; actor: { handle: string }; activity: { id: number; title: string } | null; commentBody: string | null };
type FeedItem = { kind: string; runner: { handle: string }; activity?: { id: number; commentCount: number }; record?: { eventTitle: string; finishTimeSec: number | null; rank: number | null }; eventSlug?: string; bibNumber?: string; event?: { slug: string; title: string }; participantCount?: number };

async function activity(token: string, title: string, visibility: "public" | "private" = "public") {
  const r = await api<{ data: { activity: { id: number } } }>("POST", "/api/v1/me/activities", { title, startedAt: new Date().toISOString(), distanceM: 5000, movingTimeSec: 1500, visibility }, bearer(token));
  return r.body.data.activity.id;
}

describe("ความเห็น / กระดิ่งแจ้งเตือน / ค้นหานักวิ่ง / ฟีดรวม", () => {
  beforeEach(resetDb);

  it("ความเห็น: เพิ่ม-อ่าน-ลบ (เจ้าของความเห็นหรือเจ้าของการซ้อม) นับในฟีด; private ของคนอื่น 404; ว่าง 400", async () => {
    const a = await registerRunner();
    const b = await registerRunner({ email: "b@example.com", handle: "bee" });
    const c = await registerRunner({ email: "c@example.com", handle: "cee" });
    const ta = a.body.data.token;
    const tb = b.body.data.token;
    const tc = c.body.data.token;
    const act = await activity(ta, "วิ่งเช้า");
    const priv = await activity(ta, "ลับ", "private");

    expect((await api("POST", `/api/v1/activities/${act}/comments`, { body: "สู้ๆ" })).status).toBe(401);
    expect((await api("POST", `/api/v1/activities/${act}/comments`, { body: "   " }, bearer(tb))).status).toBe(400);
    expect((await api("POST", `/api/v1/activities/${priv}/comments`, { body: "เห็นไหม" }, bearer(tb))).status).toBe(404);

    const c1 = await api<{ data: { comment: Comment } }>("POST", `/api/v1/activities/${act}/comments`, { body: "สู้ๆ นะ" }, bearer(tb));
    expect(c1.status).toBe(201);
    expect(c1.body.data.comment.runner.handle).toBe("bee");
    const c2 = await api<{ data: { comment: Comment } }>("POST", `/api/v1/activities/${act}/comments`, { body: "เก่งมาก" }, bearer(tc));

    const list = await api<{ data: { comments: Comment[] } }>("GET", `/api/v1/activities/${act}/comments`);
    expect(list.body.data.comments.map((x) => x.body)).toEqual(["สู้ๆ นะ", "เก่งมาก"]);

    // นับในฟีดของเจ้าของ
    const feed = await api<{ data: { items: FeedItem[] } }>("GET", "/api/v1/me/feed", undefined, bearer(ta));
    expect(feed.body.data.items.find((i) => i.activity?.id === act)!.activity!.commentCount).toBe(2);

    // cee ลบของ bee ไม่ได้; bee ลบของตัวเองได้; เจ้าของการซ้อม (oat) ลบของ cee ได้
    expect((await api("DELETE", `/api/v1/activities/${act}/comments`, { commentId: c1.body.data.comment.id }, bearer(tc))).status).toBe(403);
    expect((await api("DELETE", `/api/v1/activities/${act}/comments`, { commentId: c1.body.data.comment.id }, bearer(tb))).status).toBe(200);
    expect((await api("DELETE", `/api/v1/activities/${act}/comments`, { commentId: c2.body.data.comment.id }, bearer(ta))).status).toBe(200);
    const after = await api<{ data: { comments: Comment[] } }>("GET", `/api/v1/activities/${act}/comments`);
    expect(after.body.data.comments).toEqual([]);
  });

  it("กระดิ่ง: ติดตาม/ปรบมือ/ความเห็น เข้ากล่องเจ้าของ ไม่แจ้งตัวเอง ปรบมือซ้ำไม่ซ้ำรายการ อ่านแล้วนับ 0", async () => {
    const a = await registerRunner();
    const b = await registerRunner({ email: "b@example.com", handle: "bee" });
    const ta = a.body.data.token;
    const tb = b.body.data.token;
    const act = await activity(ta, "วิ่งเย็น");

    expect((await api("GET", "/api/v1/me/inbox")).status).toBe(401);

    await api("POST", "/api/v1/runners/oat/follow", undefined, bearer(tb));
    await api("POST", `/api/v1/activities/${act}/kudos`, undefined, bearer(tb));
    await api("DELETE", `/api/v1/activities/${act}/kudos`, undefined, bearer(tb));
    await api("POST", `/api/v1/activities/${act}/kudos`, undefined, bearer(tb)); // ซ้ำ → ไม่เพิ่มรายการ
    await api("POST", `/api/v1/activities/${act}/comments`, { body: "ไปด้วย!" }, bearer(tb));
    // ตัวเองปรบมือตัวเอง → ไม่แจ้ง
    await api("POST", `/api/v1/activities/${act}/kudos`, undefined, bearer(ta));

    const box = await api<{ data: { items: InboxItem[]; unread: number } }>("GET", "/api/v1/me/inbox", undefined, bearer(ta));
    expect(box.body.data.unread).toBe(3);
    expect(box.body.data.items.map((i) => i.type).sort()).toEqual(["comment", "follow", "kudos"]);
    expect(box.body.data.items.every((i) => i.actor.handle === "bee" && i.readAt === null)).toBe(true);
    const cm = box.body.data.items.find((i) => i.type === "comment")!;
    expect(cm.activity).toEqual({ id: act, title: "วิ่งเย็น" });
    expect(cm.commentBody).toBe("ไปด้วย!");

    // bee ไม่ได้รับอะไร
    const bbox = await api<{ data: { unread: number } }>("GET", "/api/v1/me/inbox", undefined, bearer(tb));
    expect(bbox.body.data.unread).toBe(0);

    const read = await api<{ data: { unread: number } }>("POST", "/api/v1/me/inbox", undefined, bearer(ta));
    expect(read.body.data.unread).toBe(0);
    const again = await api<{ data: { items: InboxItem[]; unread: number } }>("GET", "/api/v1/me/inbox", undefined, bearer(ta));
    expect(again.body.data.unread).toBe(0);
    expect(again.body.data.items.every((i) => i.readAt !== null)).toBe(true);
  });

  it("ค้นหานักวิ่ง: ตรง handle/ชื่อเล่น/Runner ID ไม่สนตัวพิมพ์ ไม่เห็นคนซ่อนโปรไฟล์ มี isFollowing/isSelf", async () => {
    const a = await registerRunner();
    const b = await registerRunner({ email: "b@example.com", handle: "bee", nickname: "บี" });
    const h = await registerRunner({ email: "h@example.com", handle: "hidden", nickname: "ซ่อน" });
    const ta = a.body.data.token;
    await api("PATCH", "/api/v1/me", { profileHidden: true }, bearer(h.body.data.token));
    await api("POST", "/api/v1/runners/bee/follow", undefined, bearer(ta));

    type Found = { handle: string; isFollowing: boolean; isSelf: boolean; runnerId: string };
    const byHandle = await api<{ data: { runners: Found[] } }>("GET", "/api/v1/runners/search?q=BEE", undefined, bearer(ta));
    expect(byHandle.body.data.runners.map((r) => r.handle)).toEqual(["bee"]);
    expect(byHandle.body.data.runners[0].isFollowing).toBe(true);

    const byNick = await api<{ data: { runners: Found[] } }>("GET", "/api/v1/runners/search?q=บี");
    expect(byNick.body.data.runners.map((r) => r.handle)).toEqual(["bee"]);
    expect(byNick.body.data.runners[0].isFollowing).toBe(false);

    const rid = b.body.data.runner.runnerId;
    const byId = await api<{ data: { runners: Found[] } }>("GET", `/api/v1/runners/search?q=${encodeURIComponent(rid.slice(-4))}`);
    expect(byId.body.data.runners.some((r) => r.handle === "bee")).toBe(true);

    const self = await api<{ data: { runners: Found[] } }>("GET", "/api/v1/runners/search?q=oat", undefined, bearer(ta));
    expect(self.body.data.runners[0].isSelf).toBe(true);

    expect((await api<{ data: { runners: Found[] } }>("GET", "/api/v1/runners/search?q=hidden")).body.data.runners).toEqual([]);
    expect((await api<{ data: { runners: Found[] } }>("GET", "/api/v1/runners/search?q=")).body.data.runners).toEqual([]);
  });

  it("ฟีดรวม: เห็นผลแข่ง ✓ (verified) และเพื่อนเข้าร่วมนัดวิ่ง ของคนที่ติดตามเท่านั้น", async () => {
    const org = await registerRunner({ email: "org@example.com", handle: "organizer" });
    const to = org.body.data.token;
    const me = await registerRunner();
    const b = await registerRunner({ email: "b@example.com", handle: "bee" });
    const c = await registerRunner({ email: "c@example.com", handle: "cee" });
    const tm = me.body.data.token;
    const tb = b.body.data.token;
    const tc = c.body.data.token;
    await api("POST", "/api/v1/runners/bee/follow", undefined, bearer(tm));

    // งานแข่ง: bee กับ cee สมัคร เช็กอิน → verified record; อัปผลให้ bee
    const race = await createRace(to);
    const rid = race.body.data.event.id;
    await setDistances(to, rid, [{ label: "10K", distanceM: 10000, price: 0, quota: 100, bibPrefix: "B", bibStart: 1 }]);
    await api("PATCH", `/api/v1/events/${rid}`, { organizerDetails }, bearer(to));
    await api("POST", `/api/v1/events/${rid}/publish`, undefined, bearer(to));
    const ds = await api<{ data: { distances: { id: number }[] } }>("GET", `/api/v1/events/${rid}/distances`);
    const d = ds.body.data.distances[0].id;
    for (const t of [tb, tc]) {
      const r = await api<{ data: { registration: { id: number } } }>("POST", `/api/v1/events/${rid}/registrations`, { distanceId: d }, bearer(t));
      await api("POST", `/api/v1/registrations/${r.body.data.registration.id}/checkin`, {}, bearer(to));
    }

    // นัดวิ่ง: bee และ cee เข้าร่วม
    const meet = await createMeetup(to, { title: "นัดซ้อมเช้า" });
    const mid = meet.body.data.event.id;
    await publish(to, mid);
    await api("POST", `/api/v1/events/${mid}/registrations`, {}, bearer(tb));
    await api("POST", `/api/v1/events/${mid}/registrations`, {}, bearer(tc));

    const feed = await api<{ data: { items: FeedItem[] } }>("GET", "/api/v1/me/feed", undefined, bearer(tm));
    const items = feed.body.data.items;
    expect(items.every((i) => i.runner.handle === "bee")).toBe(true);

    const rec = items.find((i) => i.kind === "record")!;
    expect(rec).toBeTruthy();
    expect(rec.record!.eventTitle).toBe(race.body.data.event.title);
    expect(rec.eventSlug).toBe(race.body.data.event.slug);
    expect(rec.bibNumber).toBe("B0001");

    const mt = items.find((i) => i.kind === "meetup")!;
    expect(mt).toBeTruthy();
    expect(mt.event!.title).toBe("นัดซ้อมเช้า");
    expect(mt.participantCount).toBe(2);

    // cee ไม่ได้ติดตามใคร → ฟีดว่าง (ไม่มีการซ้อมของตัวเอง)
    const cf = await api<{ data: { items: FeedItem[] } }>("GET", "/api/v1/me/feed", undefined, bearer(tc));
    expect(cf.body.data.items).toEqual([]);
  });
});
