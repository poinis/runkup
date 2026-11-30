import { beforeEach, describe, expect, it } from "vitest";
import { api, resetDb } from "./helpers";
import { bearer, createRace, organizerDetails, registerRunner, setDistances } from "./fixtures";

type Reg = { id: number; status: string; bibNumber: string | null; checkedInAt: string | null; kitReceivedAt: string | null };
type Ebib = { registrationId: number; bibNumber: string; nickname: string; fullName: string; distance: string; eventTitle: string; qr: string };

// Race ฟรี → confirmed + BIB ทันที (ไม่ต้องผ่านสลิป)
async function freeRace() {
  const org = await registerRunner({ email: "org@example.com", handle: "organizer" });
  const t = org.body.data.token;
  const created = await createRace(t);
  const id = created.body.data.event.id;
  await setDistances(t, id, [{ label: "5K", distanceM: 5000, price: 0, quota: 100, bibPrefix: "F", bibStart: 1 }]);
  await api("PATCH", `/api/v1/events/${id}`, { organizerDetails }, bearer(t));
  await api("POST", `/api/v1/events/${id}/publish`, undefined, bearer(t));
  const ds = await api<{ data: { distances: { id: number }[] } }>("GET", `/api/v1/events/${id}/distances`);
  return { id, orgToken: t, d: ds.body.data.distances[0].id };
}

async function join(token: string, eventId: number, distanceId: number) {
  const r = await api<{ data: { registration: Reg } }>("POST", `/api/v1/events/${eventId}/registrations`, { distanceId }, bearer(token));
  return r.body.data.registration;
}

describe("e-BIB + Staff + เช็กอิน", () => {
  beforeEach(resetDb);

  it("Runner ที่ confirmed เปิด e-BIB ได้ มี BIB/ชื่อ/ระยะ/QR; คนอื่นเปิดไม่ได้", async () => {
    const r = await freeRace();
    const me = await registerRunner();
    const other = await registerRunner({ email: "o@example.com", handle: "other" });
    const reg = await join(me.body.data.token, r.id, r.d);
    expect(reg.bibNumber).toBe("F0001");
    const ebib = await api<{ data: { ebib: Ebib } }>("GET", `/api/v1/registrations/${reg.id}/ebib`, undefined, bearer(me.body.data.token));
    expect(ebib.status).toBe(200);
    expect(ebib.body.data.ebib.bibNumber).toBe("F0001");
    expect(ebib.body.data.ebib.distance).toBe("5K");
    expect(ebib.body.data.ebib.qr).toMatch(/^RK1\./);
    const denied = await api("GET", `/api/v1/registrations/${reg.id}/ebib`, undefined, bearer(other.body.data.token));
    expect(denied.status).toBe(404);
  });

  it("organizer เชิญ staff ด้วย handle; staff เช็กอิน/รับของได้ idempotent; เช็กอินสร้าง Verified Record ครั้งเดียว", async () => {
    const r = await freeRace();
    const staff = await registerRunner({ email: "s@example.com", handle: "staff1" });
    const me = await registerRunner();
    const reg = await join(me.body.data.token, r.id, r.d);

    const before = await api("POST", `/api/v1/registrations/${reg.id}/checkin`, {}, bearer(staff.body.data.token));
    expect(before.status).toBe(403);

    const invite = await api<{ data: { roles: { handle: string; role: string }[] } }>("POST", `/api/v1/events/${r.id}/roles`, { handle: "staff1", role: "staff" }, bearer(r.orgToken));
    expect(invite.status).toBe(200);
    expect(invite.body.data.roles.find((x) => x.handle === "staff1")?.role).toBe("staff");

    const kit = await api<{ data: { registration: Reg } }>("POST", `/api/v1/registrations/${reg.id}/kit`, {}, bearer(staff.body.data.token));
    expect(kit.status).toBe(200);
    expect(kit.body.data.registration.kitReceivedAt).toBeTruthy();
    const ci = await api<{ data: { registration: Reg } }>("POST", `/api/v1/registrations/${reg.id}/checkin`, {}, bearer(staff.body.data.token));
    expect(ci.body.data.registration.checkedInAt).toBeTruthy();
    await api("POST", `/api/v1/registrations/${reg.id}/checkin`, {}, bearer(staff.body.data.token));

    const prof = await api<{ data: { records: { source: string; verified: boolean }[] } }>("GET", "/api/v1/runners/oat");
    expect(prof.body.data.records).toHaveLength(1);
    expect(prof.body.data.records[0].source).toBe("registration");
    expect(prof.body.data.records[0].verified).toBe(true);

    // staff แก้ตั้งค่างานไม่ได้
    const patch = await api("PATCH", `/api/v1/events/${r.id}`, { title: "x" }, bearer(staff.body.data.token));
    expect(patch.status).toBe(403);

    const removed = await api<{ data: { roles: { handle: string }[] } }>("DELETE", `/api/v1/events/${r.id}/roles`, { handle: "staff1" }, bearer(r.orgToken));
    expect(removed.body.data.roles.find((x) => x.handle === "staff1")).toBeUndefined();
    const after = await api("POST", `/api/v1/registrations/${reg.id}/kit`, {}, bearer(staff.body.data.token));
    expect(after.status).toBe(403);
  });

  it("ค้นหาผู้สมัครด้วย BIB/ชื่อ/Runner ID และ resolve จาก QR; QR ปลอมถูกปฏิเสธ", async () => {
    const r = await freeRace();
    const me = await registerRunner();
    const reg = await join(me.body.data.token, r.id, r.d);
    const ebib = await api<{ data: { ebib: Ebib } }>("GET", `/api/v1/registrations/${reg.id}/ebib`, undefined, bearer(me.body.data.token));

    const byBib = await api<{ data: { registrations: Reg[] } }>("GET", `/api/v1/events/${r.id}/registrations?q=F0001`, undefined, bearer(r.orgToken));
    expect(byBib.body.data.registrations.map((x) => x.id)).toEqual([reg.id]);
    const byName = await api<{ data: { registrations: Reg[] } }>("GET", `/api/v1/events/${r.id}/registrations?q=โอ๊ต`, undefined, bearer(r.orgToken));
    expect(byName.body.data.registrations.map((x) => x.id)).toEqual([reg.id]);
    const byRk = await api<{ data: { registrations: Reg[] } }>("GET", `/api/v1/events/${r.id}/registrations?q=RK-000002`, undefined, bearer(r.orgToken));
    expect(byRk.body.data.registrations.map((x) => x.id)).toEqual([reg.id]);

    const scan = await api<{ data: { registration: Reg } }>("POST", `/api/v1/events/${r.id}/scan`, { qr: ebib.body.data.ebib.qr }, bearer(r.orgToken));
    expect(scan.status).toBe(200);
    expect(scan.body.data.registration.id).toBe(reg.id);
    const fake = await api<{ error: { code: string } }>("POST", `/api/v1/events/${r.id}/scan`, { qr: "RK1.999.deadbeef" }, bearer(r.orgToken));
    expect(fake.status).toBe(400);
    expect(fake.body.error.code).toBe("invalid_qr");
  });

  it("เช็กอินได้เฉพาะ confirmed; ไม่มีสิทธิ์ 403", async () => {
    const r = await freeRace();
    const me = await registerRunner();
    const reg = await join(me.body.data.token, r.id, r.d);
    await api("POST", `/api/v1/registrations/${reg.id}/cancel`, undefined, bearer(me.body.data.token));
    const ci = await api<{ error: { code: string } }>("POST", `/api/v1/registrations/${reg.id}/checkin`, {}, bearer(r.orgToken));
    expect(ci.status).toBe(409);
    const self = await api("POST", `/api/v1/registrations/${reg.id}/checkin`, {}, bearer(me.body.data.token));
    expect(self.status).toBe(403);
  });
});
