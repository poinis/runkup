import { beforeEach, describe, expect, it } from "vitest";
import { api, resetDb } from "./helpers";
import { bearer, createMeetup, publish, registerRunner, type EventDto } from "./fixtures";

type RegDto = { id: number; status: string; event: EventDto; createdAt: string };

async function setupPublishedMeetup() {
  const org = await registerRunner({ email: "org@example.com", handle: "organizer" });
  const created = await createMeetup(org.body.data.token);
  await publish(org.body.data.token, created.body.data.event.id);
  return { orgToken: org.body.data.token, event: created.body.data.event };
}

const join = (token: string, id: number) =>
  api<{ data: { registration: RegDto } } & { error?: { code: string } }>("POST", `/api/v1/events/${id}/registrations`, {}, bearer(token));

describe("เข้าร่วม Meetup", () => {
  beforeEach(resetDb);

  it("กดไปด้วย → confirmed ทันที และปรากฏในรายการของฉัน", async () => {
    const { event } = await setupPublishedMeetup();
    const me = await registerRunner();
    const res = await join(me.body.data.token, event.id);
    expect(res.status).toBe(201);
    expect(res.body.data.registration.status).toBe("confirmed");

    const mine = await api<{ data: { registrations: RegDto[] } }>("GET", "/api/v1/me/registrations", undefined, bearer(me.body.data.token));
    expect(mine.body.data.registrations.map((r) => r.event.id)).toEqual([event.id]);
  });

  it("สมัครซ้ำได้ 409", async () => {
    const { event } = await setupPublishedMeetup();
    const me = await registerRunner();
    await join(me.body.data.token, event.id);
    const dup = await join(me.body.data.token, event.id);
    expect(dup.status).toBe(409);
    expect(dup.body.error?.code).toBe("already_registered");
  });

  it("หน้างานบอกจำนวนคนไปและสถานะของฉัน", async () => {
    const { event } = await setupPublishedMeetup();
    const a = await registerRunner();
    const b = await registerRunner({ email: "b@example.com", handle: "bee" });
    await join(a.body.data.token, event.id);
    await join(b.body.data.token, event.id);

    const page = await api<{ data: { event: EventDto; participantCount: number; myRegistration: RegDto | null } }>(
      "GET",
      `/api/v1/events/${event.slug}`,
      undefined,
      bearer(a.body.data.token),
    );
    expect(page.body.data.participantCount).toBe(2);
    expect(page.body.data.myRegistration?.status).toBe("confirmed");

    const anon = await api<{ data: { participantCount: number; myRegistration: RegDto | null } }>("GET", `/api/v1/events/${event.slug}`);
    expect(anon.body.data.participantCount).toBe(2);
    expect(anon.body.data.myRegistration).toBeNull();
  });

  it("ยกเลิกแล้วหายจากรายการ และจำนวนคนลด สมัครใหม่ได้", async () => {
    const { event } = await setupPublishedMeetup();
    const me = await registerRunner();
    const r = await join(me.body.data.token, event.id);
    const cancel = await api<{ data: { registration: RegDto } }>("POST", `/api/v1/registrations/${r.body.data.registration.id}/cancel`, undefined, bearer(me.body.data.token));
    expect(cancel.status).toBe(200);
    expect(cancel.body.data.registration.status).toBe("cancelled");

    const mine = await api<{ data: { registrations: RegDto[] } }>("GET", "/api/v1/me/registrations", undefined, bearer(me.body.data.token));
    expect(mine.body.data.registrations.filter((x) => x.status !== "cancelled")).toEqual([]);

    const page = await api<{ data: { participantCount: number } }>("GET", `/api/v1/events/${event.slug}`);
    expect(page.body.data.participantCount).toBe(0);

    const again = await join(me.body.data.token, event.id);
    expect(again.status).toBe(201);
  });

  it("งานที่ยังไม่เผยแพร่/ปิดรับ/นอกช่วงเวลา สมัครไม่ได้", async () => {
    const org = await registerRunner({ email: "org@example.com", handle: "organizer" });
    const me = await registerRunner();
    const draft = await createMeetup(org.body.data.token);
    const d = await join(me.body.data.token, draft.body.data.event.id);
    expect(d.status).toBe(404);

    const notYet = await createMeetup(org.body.data.token, { registrationOpensAt: "2031-01-01T00:00:00.000Z", registrationClosesAt: "2031-02-01T00:00:00.000Z", startsAt: "2031-03-01T00:00:00.000Z" });
    await publish(org.body.data.token, notYet.body.data.event.id);
    const n = await join(me.body.data.token, notYet.body.data.event.id);
    expect(n.status).toBe(409);
    expect(n.body.error?.code).toBe("registration_closed");

    const open = await createMeetup(org.body.data.token);
    await publish(org.body.data.token, open.body.data.event.id);
    await api("POST", `/api/v1/events/${open.body.data.event.id}/close`, undefined, bearer(org.body.data.token));
    const c = await join(me.body.data.token, open.body.data.event.id);
    expect(c.status).toBe(409);
  });

  it("ยกเลิกของคนอื่นไม่ได้ (403) และไม่ล็อกอินสมัครไม่ได้ (401)", async () => {
    const { event } = await setupPublishedMeetup();
    const a = await registerRunner();
    const b = await registerRunner({ email: "b@example.com", handle: "bee" });
    const r = await join(a.body.data.token, event.id);
    const res = await api("POST", `/api/v1/registrations/${r.body.data.registration.id}/cancel`, undefined, bearer(b.body.data.token));
    expect(res.status).toBe(403);
    const anon = await api("POST", `/api/v1/events/${event.id}/registrations`, {});
    expect(anon.status).toBe(401);
  });

  it("organizer เห็นรายชื่อผู้เข้าร่วม คนอื่นไม่เห็น", async () => {
    const { event, orgToken } = await setupPublishedMeetup();
    const a = await registerRunner();
    await join(a.body.data.token, event.id);
    const list = await api<{ data: { registrations: { runner: { handle: string } }[] } }>("GET", `/api/v1/events/${event.id}/registrations`, undefined, bearer(orgToken));
    expect(list.status).toBe(200);
    expect(list.body.data.registrations.map((r) => r.runner.handle)).toEqual(["oat"]);
    const denied = await api("GET", `/api/v1/events/${event.id}/registrations`, undefined, bearer(a.body.data.token));
    expect(denied.status).toBe(403);
  });
});
