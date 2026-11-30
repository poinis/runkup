import { beforeEach, describe, expect, it } from "vitest";
import { api, resetDb } from "./helpers";
import { bearer, createMeetup, publish, registerRunner, lumpiniMeetup, type EventDto } from "./fixtures";

describe("สร้าง Meetup", () => {
  beforeEach(resetDb);

  it("Runner สร้าง Meetup ได้ เริ่มเป็น draft และตัวเองเป็น organizer", async () => {
    const { body: me } = await registerRunner();
    const { status, body } = await createMeetup(me.data.token);
    expect(status).toBe(201);
    expect(body.data.event.status).toBe("draft");
    expect(body.data.event.type).toBe("meetup");
    expect(body.data.event.slug).toMatch(/^[a-z0-9-]+$/);
    expect(body.data.event.organizer.handle).toBe("oat");
  });

  it("ไม่ล็อกอินสร้างไม่ได้", async () => {
    const { status } = await api("POST", "/api/v1/events", lumpiniMeetup);
    expect(status).toBe(401);
  });

  it("Meetup ฟรีเผยแพร่ได้ทันที และเปิดหน้างานสาธารณะได้โดยไม่ล็อกอิน", async () => {
    const { body: me } = await registerRunner();
    const created = await createMeetup(me.data.token);
    const pub = await publish(me.data.token, created.body.data.event.id);
    expect(pub.status).toBe(200);
    expect(pub.body.data.event.status).toBe("published");

    const page = await api<{ data: { event: EventDto } }>("GET", `/api/v1/events/${created.body.data.event.slug}`);
    expect(page.status).toBe(200);
    expect(page.body.data.event.title).toBe("วิ่งสวนลุม 10 รอบ");
  });

  it("งาน draft คนอื่นเปิดดูไม่ได้ แต่ organizer เปิดได้", async () => {
    const { body: me } = await registerRunner();
    const created = await createMeetup(me.data.token);
    const slug = created.body.data.event.slug;
    const anon = await api("GET", `/api/v1/events/${slug}`);
    expect(anon.status).toBe(404);
    const own = await api("GET", `/api/v1/events/${slug}`, undefined, bearer(me.data.token));
    expect(own.status).toBe(200);
  });

  it("คนอื่นแก้ไข/เผยแพร่งานไม่ได้ (403)", async () => {
    const { body: a } = await registerRunner();
    const { body: b } = await registerRunner({ email: "b@example.com", handle: "bee" });
    const created = await createMeetup(a.data.token);
    const id = created.body.data.event.id;
    const patch = await api<{ error: { code: string } }>("PATCH", `/api/v1/events/${id}`, { title: "แฮก" }, bearer(b.data.token));
    expect(patch.status).toBe(403);
    expect(patch.body.error.code).toBe("forbidden");
    const pub = await publish(b.data.token, id);
    expect(pub.status).toBe(403);
  });

  it("organizer แก้ไขรายละเอียดได้ และปิด/ยกเลิกงานได้", async () => {
    const { body: me } = await registerRunner();
    const created = await createMeetup(me.data.token);
    const id = created.body.data.event.id;
    const patch = await api<{ data: { event: EventDto } }>("PATCH", `/api/v1/events/${id}`, { title: "วิ่งสวนลุม 12 รอบ", distanceM: 30000 }, bearer(me.data.token));
    expect(patch.status).toBe(200);
    expect(patch.body.data.event.title).toBe("วิ่งสวนลุม 12 รอบ");
    expect(patch.body.data.event.distanceM).toBe(30000);

    await publish(me.data.token, id);
    const closed = await api<{ data: { event: EventDto } }>("POST", `/api/v1/events/${id}/close`, undefined, bearer(me.data.token));
    expect(closed.body.data.event.status).toBe("closed");
    const cancelled = await api<{ data: { event: EventDto } }>("POST", `/api/v1/events/${id}/cancel`, undefined, bearer(me.data.token));
    expect(cancelled.body.data.event.status).toBe("cancelled");
  });

  it("ข้อมูลไม่ครบสร้างไม่ได้ (400)", async () => {
    const { body: me } = await registerRunner();
    const { status, body } = await api<{ error: { code: string } }>(
      "POST",
      "/api/v1/events",
      { ...lumpiniMeetup, title: "", startsAt: "ไม่ใช่วันที่" },
      bearer(me.data.token),
    );
    expect(status).toBe(400);
    expect(body.error.code).toBe("bad_request");
  });
});

describe("รายการงาน", () => {
  beforeEach(resetDb);

  it("แสดงเฉพาะงานที่เผยแพร่และยังไม่ผ่านไป กรองตามประเภท/จังหวัด/ช่วงวันได้", async () => {
    const { body: me } = await registerRunner();
    const t = me.data.token;
    const a = await createMeetup(t, { title: "กรุงเทพ" });
    await publish(t, a.body.data.event.id);
    const b = await createMeetup(t, { title: "ชลบุรี", province: "ชลบุรี", startsAt: "2030-02-01T00:00:00.000Z" });
    await publish(t, b.body.data.event.id);
    await createMeetup(t, { title: "ยังไม่เผยแพร่" });
    const past = await createMeetup(t, { title: "ผ่านไปแล้ว", startsAt: "2020-01-01T00:00:00.000Z", registrationOpensAt: "2019-12-01T00:00:00.000Z", registrationClosesAt: "2019-12-31T00:00:00.000Z" });
    await publish(t, past.body.data.event.id);

    const all = await api<{ data: { events: EventDto[] } }>("GET", "/api/v1/events");
    expect(all.body.data.events.map((e) => e.title)).toEqual(["กรุงเทพ", "ชลบุรี"]);

    const chon = await api<{ data: { events: EventDto[] } }>("GET", "/api/v1/events?province=ชลบุรี");
    expect(chon.body.data.events.map((e) => e.title)).toEqual(["ชลบุรี"]);

    const jan = await api<{ data: { events: EventDto[] } }>("GET", "/api/v1/events?from=2030-01-01&to=2030-01-31");
    expect(jan.body.data.events.map((e) => e.title)).toEqual(["กรุงเทพ"]);

    const race = await api<{ data: { events: EventDto[] } }>("GET", "/api/v1/events?type=race");
    expect(race.body.data.events).toEqual([]);
  });

  it("organizer เห็นงานของตัวเองทุกสถานะที่ /me/events", async () => {
    const { body: me } = await registerRunner();
    await createMeetup(me.data.token, { title: "draft" });
    const p = await createMeetup(me.data.token, { title: "pub" });
    await publish(me.data.token, p.body.data.event.id);
    const mine = await api<{ data: { events: EventDto[] } }>("GET", "/api/v1/me/events", undefined, bearer(me.data.token));
    expect(mine.status).toBe(200);
    expect(mine.body.data.events.map((e) => e.title).sort()).toEqual(["draft", "pub"]);
  });
});
