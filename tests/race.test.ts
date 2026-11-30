import { beforeEach, describe, expect, it } from "vitest";
import { api, resetDb, testDb } from "./helpers";
import { bearer, createRace, organizerDetails, registerRunner, setDistances, type Addon, type EventDto, type RaceEvent } from "./fixtures";

async function makeAdmin(handle: string) {
  await testDb().query(`update runners set is_admin = true where handle = $1`, [handle]);
}

describe("สร้าง Race", () => {
  beforeEach(resetDb);

  it("ตั้งหลายระยะ ราคา โควตา ช่วง BIB และ add-on ได้; หน้างานแสดงระยะ", async () => {
    const org = await registerRunner({ email: "org@example.com", handle: "organizer" });
    const t = org.body.data.token;
    const created = await createRace(t);
    expect(created.status).toBe(201);
    const id = created.body.data.event.id;

    const d = await setDistances(t, id, [
      { label: "5K", distanceM: 5000, price: 500, quota: 300, bibPrefix: "A", bibStart: 1 },
      { label: "10K", distanceM: 10000, price: 700, quota: 200, bibPrefix: "B", bibStart: 1001 },
    ]);
    expect(d.status).toBe(200);
    expect(d.body.data.distances.map((x) => x.label)).toEqual(["5K", "10K"]);

    const a = await api<{ data: { addons: Addon[] } }>("PUT", `/api/v1/events/${id}/addons`, { addons: [{ name: "เสื้อเพิ่ม", price: 350 }] }, bearer(t));
    expect(a.body.data.addons[0].price).toBe(350);

    const page = await api<{ data: { event: RaceEvent } }>("GET", `/api/v1/events/${id}`, undefined, bearer(t));
    expect(page.body.data.event.distances).toHaveLength(2);
    expect(page.body.data.event.addons).toHaveLength(1);
    expect(page.body.data.event.requiresPayment).toBe(true);
  });

  it("Race ที่ทุกระยะฟรี เผยแพร่ได้ทันที", async () => {
    const org = await registerRunner({ email: "org@example.com", handle: "organizer" });
    const t = org.body.data.token;
    const created = await createRace(t);
    const id = created.body.data.event.id;
    await setDistances(t, id, [{ label: "Fun Run", distanceM: 3000, price: 0, quota: 100 }]);
    const pub = await api<{ data: { event: RaceEvent } }>("POST", `/api/v1/events/${id}/publish`, undefined, bearer(t));
    expect(pub.status).toBe(200);
    expect(pub.body.data.event.status).toBe("published");
    expect(pub.body.data.event.requiresPayment).toBe(false);
  });

  it("Race เก็บเงิน: ต้องมีข้อมูลผู้จัดครบก่อนเผยแพร่ → เข้าคิว pending_approval ไม่ปรากฏสาธารณะ", async () => {
    const org = await registerRunner({ email: "org@example.com", handle: "organizer" });
    const t = org.body.data.token;
    const created = await createRace(t);
    const id = created.body.data.event.id;
    await setDistances(t, id, [{ label: "10K", distanceM: 10000, price: 700, quota: 200 }]);

    const noDetails = await api<{ error: { code: string } }>("POST", `/api/v1/events/${id}/publish`, undefined, bearer(t));
    expect(noDetails.status).toBe(400);
    expect(noDetails.body.error.code).toBe("organizer_details_required");

    const noDist = await createRace(t, { title: "ไม่มีระยะ" });
    await api("PATCH", `/api/v1/events/${noDist.body.data.event.id}`, { organizerDetails }, bearer(t));
    const nd = await api<{ error: { code: string } }>("POST", `/api/v1/events/${noDist.body.data.event.id}/publish`, undefined, bearer(t));
    expect(nd.status).toBe(400);
    expect(nd.body.error.code).toBe("distances_required");

    const patched = await api<{ data: { event: RaceEvent } }>(
      "PATCH",
      `/api/v1/events/${id}`,
      { organizerDetails, requiredPrivateFields: ["nationalId", "emergency"], paymentWindowHours: 12 },
      bearer(t),
    );
    expect(patched.body.data.event.organizerDetails.bankAccount).toBe("1234567890");
    expect(patched.body.data.event.requiredPrivateFields).toEqual(["nationalId", "emergency"]);
    expect(patched.body.data.event.paymentWindowHours).toBe(12);

    const pub = await api<{ data: { event: RaceEvent } }>("POST", `/api/v1/events/${id}/publish`, undefined, bearer(t));
    expect(pub.body.data.event.status).toBe("pending_approval");

    const list = await api<{ data: { events: EventDto[] } }>("GET", "/api/v1/events?type=race");
    expect(list.body.data.events).toEqual([]);
  });

  it("แอดมินเห็นคิว อนุมัติแล้วงานเผยแพร่; คนธรรมดาเรียก admin ได้ 403", async () => {
    const org = await registerRunner({ email: "org@example.com", handle: "organizer" });
    const t = org.body.data.token;
    const created = await createRace(t);
    const id = created.body.data.event.id;
    await setDistances(t, id, [{ label: "10K", distanceM: 10000, price: 700, quota: 200 }]);
    await api("PATCH", `/api/v1/events/${id}`, { organizerDetails }, bearer(t));
    await api("POST", `/api/v1/events/${id}/publish`, undefined, bearer(t));

    const denied = await api("GET", "/api/v1/admin/approvals", undefined, bearer(t));
    expect(denied.status).toBe(403);

    const admin = await registerRunner({ email: "admin@example.com", handle: "admin" });
    await makeAdmin("admin");
    const queue = await api<{ data: { events: RaceEvent[] } }>("GET", "/api/v1/admin/approvals", undefined, bearer(admin.body.data.token));
    expect(queue.status).toBe(200);
    expect(queue.body.data.events.map((e) => e.id)).toEqual([id]);
    expect(queue.body.data.events[0].organizerDetails.orgName).toBe("Holiday Sport Creation");

    const ok = await api<{ data: { event: RaceEvent } }>("POST", `/api/v1/admin/events/${id}/approve`, { note: "ok" }, bearer(admin.body.data.token));
    expect(ok.body.data.event.status).toBe("published");

    const list = await api<{ data: { events: EventDto[] } }>("GET", "/api/v1/events?type=race");
    expect(list.body.data.events.map((e) => e.id)).toEqual([id]);
  });

  it("แอดมินปฏิเสธพร้อมหมายเหตุ → กลับเป็น draft และ organizer เห็นเหตุผล", async () => {
    const org = await registerRunner({ email: "org@example.com", handle: "organizer" });
    const t = org.body.data.token;
    const created = await createRace(t);
    const id = created.body.data.event.id;
    await setDistances(t, id, [{ label: "10K", distanceM: 10000, price: 700, quota: 200 }]);
    await api("PATCH", `/api/v1/events/${id}`, { organizerDetails }, bearer(t));
    await api("POST", `/api/v1/events/${id}/publish`, undefined, bearer(t));
    const admin = await registerRunner({ email: "admin@example.com", handle: "admin" });
    await makeAdmin("admin");
    const rej = await api<{ data: { event: RaceEvent & { reviewNote: string | null } } }>(
      "POST",
      `/api/v1/admin/events/${id}/reject`,
      { note: "ขอเลขบัญชีบริษัท" },
      bearer(admin.body.data.token),
    );
    expect(rej.body.data.event.status).toBe("draft");
    const mine = await api<{ data: { event: { status: string; reviewNote: string | null } } }>("GET", `/api/v1/events/${id}`, undefined, bearer(t));
    expect(mine.body.data.event.status).toBe("draft");
    expect(mine.body.data.event.reviewNote).toBe("ขอเลขบัญชีบริษัท");
  });

  it("ระยะซ้ำชื่อ/ราคาติดลบ ถูกปฏิเสธ และคนอื่นตั้งระยะไม่ได้", async () => {
    const org = await registerRunner({ email: "org@example.com", handle: "organizer" });
    const other = await registerRunner();
    const created = await createRace(org.body.data.token);
    const id = created.body.data.event.id;
    const dup = await setDistances(org.body.data.token, id, [
      { label: "5K", distanceM: 5000, price: 0, quota: 1 },
      { label: "5K", distanceM: 5000, price: 0, quota: 1 },
    ]);
    expect(dup.status).toBe(400);
    const neg = await setDistances(org.body.data.token, id, [{ label: "5K", distanceM: 5000, price: -1, quota: 1 }]);
    expect(neg.status).toBe(400);
    const forbidden = await setDistances(other.body.data.token, id, [{ label: "5K", distanceM: 5000, price: 0, quota: 1 }]);
    expect(forbidden.status).toBe(403);
  });
});
