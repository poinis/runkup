import { beforeEach, describe, expect, it } from "vitest";
import { api, resetDb } from "./helpers";
import { bearer, createMeetup, publish, registerRunner, lumpiniMeetup } from "./fixtures";

type Record = { id: number; source: string; verified: boolean; distanceM: number; eventTitle: string; date: string };
type Profile = {
  runner: { handle: string; hidden?: boolean };
  stats: { eventCount: number; totalDistanceM: number; verifiedCount: number } | null;
  records: Record[];
};

// Meetup ที่เริ่มในอีก 30 นาที (อยู่ในช่วงเช็กอิน) ใกล้สวนลุม
const soon = () => {
  const start = new Date(Date.now() + 30 * 60_000);
  return { startsAt: start.toISOString(), registrationClosesAt: new Date(start.getTime() - 60_000).toISOString() };
};

async function meetupWithParticipants() {
  const org = await registerRunner({ email: "org@example.com", handle: "organizer" });
  const t = org.body.data.token;
  const created = await createMeetup(t, soon());
  const event = created.body.data.event;
  await publish(t, event.id);
  const a = await registerRunner();
  const b = await registerRunner({ email: "b@example.com", handle: "bee" });
  const ra = await api<{ data: { registration: { id: number } } }>("POST", `/api/v1/events/${event.id}/registrations`, {}, bearer(a.body.data.token));
  const rb = await api<{ data: { registration: { id: number } } }>("POST", `/api/v1/events/${event.id}/registrations`, {}, bearer(b.body.data.token));
  return { orgToken: t, event, a: a.body.data.token, b: b.body.data.token, regA: ra.body.data.registration.id, regB: rb.body.data.registration.id };
}

describe("เช็กชื่อ Meetup → Verified Record", () => {
  beforeEach(resetDb);

  it("organizer ติ๊กชื่อ → ผู้มาได้ Verified Record ระยะเท่างาน และโปรไฟล์สาธารณะแสดงสถิติ", async () => {
    const s = await meetupWithParticipants();
    const res = await api<{ data: { checkedIn: number } }>("POST", `/api/v1/events/${s.event.id}/attendance`, { registrationIds: [s.regA] }, bearer(s.orgToken));
    expect(res.status).toBe(200);
    expect(res.body.data.checkedIn).toBe(1);

    const prof = await api<{ data: Profile }>("GET", "/api/v1/runners/oat");
    expect(prof.body.data.stats?.eventCount).toBe(1);
    expect(prof.body.data.stats?.totalDistanceM).toBe(lumpiniMeetup.distanceM);
    expect(prof.body.data.records).toHaveLength(1);
    expect(prof.body.data.records[0].verified).toBe(true);
    expect(prof.body.data.records[0].source).toBe("meetup_checkin");
    expect(prof.body.data.records[0].eventTitle).toBe(lumpiniMeetup.title);

    const other = await api<{ data: Profile }>("GET", "/api/v1/runners/bee");
    expect(other.body.data.records).toHaveLength(0);
  });

  it("เช็กชื่อซ้ำไม่สร้าง record ซ้ำ", async () => {
    const s = await meetupWithParticipants();
    await api("POST", `/api/v1/events/${s.event.id}/attendance`, { registrationIds: [s.regA] }, bearer(s.orgToken));
    await api("POST", `/api/v1/events/${s.event.id}/attendance`, { registrationIds: [s.regA, s.regA] }, bearer(s.orgToken));
    const prof = await api<{ data: Profile }>("GET", "/api/v1/runners/oat");
    expect(prof.body.data.records).toHaveLength(1);
  });

  it("คนที่ไม่ใช่ทีมงานเช็กชื่อไม่ได้ (403)", async () => {
    const s = await meetupWithParticipants();
    const res = await api("POST", `/api/v1/events/${s.event.id}/attendance`, { registrationIds: [s.regA] }, bearer(s.a));
    expect(res.status).toBe(403);
  });

  it("Runner เช็กอินเองด้วย GPS ใกล้จุดนัดในช่วงเวลา → Verified Record; ไกลเกิน 300 ม. ถูกปฏิเสธ", async () => {
    const s = await meetupWithParticipants();
    const far = await api<{ error: { code: string } }>("POST", `/api/v1/events/${s.event.id}/meetup-checkin`, { lat: 13.75, lng: 100.55 }, bearer(s.a));
    expect(far.status).toBe(409);
    expect(far.body.error.code).toBe("too_far");

    const near = await api<{ data: { record: Record } }>("POST", `/api/v1/events/${s.event.id}/meetup-checkin`, { lat: 13.7309, lng: 100.5419 }, bearer(s.a));
    expect(near.status).toBe(201);
    expect(near.body.data.record.verified).toBe(true);

    const again = await api<{ error: { code: string } }>("POST", `/api/v1/events/${s.event.id}/meetup-checkin`, { lat: 13.7309, lng: 100.5419 }, bearer(s.a));
    expect(again.status).toBe(409);
    expect(again.body.error.code).toBe("already_checked_in");
  });

  it("เช็กอิน GPS นอกช่วงเวลางาน หรือไม่ได้สมัคร ถูกปฏิเสธ", async () => {
    const org = await registerRunner({ email: "org2@example.com", handle: "organizer2" });
    const future = await createMeetup(org.body.data.token); // เริ่มปี 2030
    await publish(org.body.data.token, future.body.data.event.id);
    const me = await registerRunner({ email: "me2@example.com", handle: "me2" });
    await api("POST", `/api/v1/events/${future.body.data.event.id}/registrations`, {}, bearer(me.body.data.token));
    const res = await api<{ error: { code: string } }>("POST", `/api/v1/events/${future.body.data.event.id}/meetup-checkin`, { lat: 13.7308, lng: 100.5418 }, bearer(me.body.data.token));
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe("checkin_window_closed");

    const s = await meetupWithParticipants();
    const stranger = await registerRunner({ email: "s@example.com", handle: "stranger" });
    const notReg = await api<{ error: { code: string } }>("POST", `/api/v1/events/${s.event.id}/meetup-checkin`, { lat: 13.7308, lng: 100.5418 }, bearer(stranger.body.data.token));
    expect(notReg.status).toBe(409);
    expect(notReg.body.error.code).toBe("not_registered");
  });

  it("โปรไฟล์ที่ซ่อนไม่แสดงสถิติ/ประวัติ", async () => {
    const s = await meetupWithParticipants();
    await api("POST", `/api/v1/events/${s.event.id}/attendance`, { registrationIds: [s.regA] }, bearer(s.orgToken));
    await api("PATCH", "/api/v1/me", { profileHidden: true }, bearer(s.a));
    const prof = await api<{ data: Profile }>("GET", "/api/v1/runners/oat");
    expect(prof.body.data.runner.hidden).toBe(true);
    expect(prof.body.data.stats).toBeNull();
    expect(prof.body.data.records).toEqual([]);
  });

  it("เจ้าของดูประวัติตัวเองได้ที่ /me/records แม้ซ่อนโปรไฟล์", async () => {
    const s = await meetupWithParticipants();
    await api("POST", `/api/v1/events/${s.event.id}/attendance`, { registrationIds: [s.regA] }, bearer(s.orgToken));
    await api("PATCH", "/api/v1/me", { profileHidden: true }, bearer(s.a));
    const mine = await api<{ data: { records: Record[]; stats: { eventCount: number } } }>("GET", "/api/v1/me/records", undefined, bearer(s.a));
    expect(mine.status).toBe(200);
    expect(mine.body.data.records).toHaveLength(1);
    expect(mine.body.data.stats.eventCount).toBe(1);
  });
});
