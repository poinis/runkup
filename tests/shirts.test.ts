import { beforeEach, describe, expect, it } from "vitest";
import { api, resetDb, testDb } from "./helpers";
import { bearer, createRace, organizerDetails, registerRunner, setDistances } from "./fixtures";

type Size = { label: string; stock: number | null; taken: number; left: number | null };
type Shirts = { mode: string; cutoffAt: string | null; sizes: Size[] };
type Reg = { id: number; status: string; shirtSize: string | null };

async function race(shirts?: { mode: string; cutoffAt?: string | null; sizes?: { label: string; stock: number | null }[] }) {
  const org = await registerRunner({ email: "org@example.com", handle: "organizer" });
  const t = org.body.data.token;
  const created = await createRace(t);
  const id = created.body.data.event.id;
  await setDistances(t, id, [{ label: "5K", distanceM: 5000, price: 0, quota: 100 }]);
  if (shirts) {
    const r = await api<{ data: { shirts: Shirts } }>("PUT", `/api/v1/events/${id}/shirts`, shirts, bearer(t));
    expect(r.status).toBe(200);
  }
  await api("PATCH", `/api/v1/events/${id}`, { organizerDetails }, bearer(t));
  await api("POST", `/api/v1/events/${id}/publish`, undefined, bearer(t));
  const ds = await api<{ data: { distances: { id: number }[] } }>("GET", `/api/v1/events/${id}/distances`);
  return { id, orgToken: t, d: ds.body.data.distances[0].id };
}

const join = (token: string, eventId: number, distanceId: number, shirtSize?: string | null) =>
  api<{ data: { registration: Reg } } & { error?: { code: string } }>("POST", `/api/v1/events/${eventId}/registrations`, { distanceId, shirtSize }, bearer(token));

const future = new Date(Date.now() + 7 * 86_400_000).toISOString();
const past = new Date(Date.now() - 86_400_000).toISOString();

describe("เสื้อ", () => {
  beforeEach(resetDb);

  it("โหมด none: ไม่มีฟิลด์ไซซ์ (ส่งมาถูกละเลย)", async () => {
    const r = await race();
    const me = await registerRunner();
    const res = await join(me.body.data.token, r.id, r.d, "L");
    expect(res.status).toBe(201);
    expect(res.body.data.registration.shirtSize).toBeNull();
  });

  it("โหมด limited: ต้องเลือกไซซ์ที่มีสต็อก; หมดแล้วเลือกไม่ได้ แต่ 'ไม่รับเสื้อ' ได้", async () => {
    const r = await race({ mode: "limited", sizes: [{ label: "M", stock: 1 }, { label: "L", stock: 0 }] });
    const a = await registerRunner();
    const b = await registerRunner({ email: "b@example.com", handle: "bee" });
    const noSize = await join(a.body.data.token, r.id, r.d);
    expect(noSize.status).toBe(400);
    expect(noSize.body.error?.code).toBe("shirt_size_required");
    expect((await join(a.body.data.token, r.id, r.d, "M")).status).toBe(201);
    const gone = await join(b.body.data.token, r.id, r.d, "M");
    expect(gone.status).toBe(409);
    expect(gone.body.error?.code).toBe("shirt_out_of_stock");
    expect((await join(b.body.data.token, r.id, r.d, "L")).body.error?.code).toBe("shirt_out_of_stock");
    const noShirt = await join(b.body.data.token, r.id, r.d, "none");
    expect(noShirt.status).toBe(201);
    expect(noShirt.body.data.registration.shirtSize).toBe("none");
  });

  it("โหมด cutoff ก่อนตัดยอด: เลือกไซซ์อิสระไม่จำกัด แต่เปลี่ยนไซซ์เองหลังสมัครไม่ได้", async () => {
    const r = await race({ mode: "cutoff", cutoffAt: future, sizes: [{ label: "S", stock: null }, { label: "M", stock: null }] });
    const a = await registerRunner();
    const reg = await join(a.body.data.token, r.id, r.d, "S");
    expect(reg.status).toBe(201);
    const change = await api<{ data: { registration: Reg } }>("PATCH", `/api/v1/registrations/${reg.body.data.registration.id}/shirt`, { shirtSize: "M" }, bearer(a.body.data.token));
    expect(change.status).toBe(403);
    expect((change.body as unknown as { error: { code: string } }).error.code).toBe("shirt_change_disabled");
  });

  it("โหมด cutoff หลังตัดยอด: ตรวจสต็อก, เปลี่ยนไซซ์ไม่ได้, ไซซ์หมด→ไม่รับเสื้อได้", async () => {
    const r = await race({ mode: "cutoff", cutoffAt: future, sizes: [{ label: "M", stock: null }] });
    const a = await registerRunner();
    const b = await registerRunner({ email: "b@example.com", handle: "bee" });
    const early = await join(a.body.data.token, r.id, r.d, "M");
    // ผู้จัดตัดยอดแล้วกรอกสต็อกคงเหลือ: M เหลือ 0 (ของ a ล็อกไว้แล้วไม่นับ)
    const after = await api<{ data: { shirts: Shirts } }>("PUT", `/api/v1/events/${r.id}/shirts`, { mode: "cutoff", cutoffAt: past, sizes: [{ label: "M", stock: 0 }, { label: "L", stock: 2 }] }, bearer(r.orgToken));
    expect(after.status).toBe(200);
    const locked = await api<{ error: { code: string } }>("PATCH", `/api/v1/registrations/${early.body.data.registration.id}/shirt`, { shirtSize: "L" }, bearer(a.body.data.token));
    expect(locked.status).toBe(403);
    expect(locked.body.error.code).toBe("shirt_change_disabled");
    expect((await join(b.body.data.token, r.id, r.d, "M")).body.error?.code).toBe("shirt_out_of_stock");
    expect((await join(b.body.data.token, r.id, r.d, "L")).status).toBe(201);
  });

  it("สรุปยอดต่อไซซ์แยก confirmed/pending และคำนวณที่เหลือ", async () => {
    const r = await race({ mode: "limited", sizes: [{ label: "M", stock: 5 }, { label: "L", stock: 5 }] });
    const a = await registerRunner();
    const b = await registerRunner({ email: "b@example.com", handle: "bee" });
    await join(a.body.data.token, r.id, r.d, "M");
    await join(b.body.data.token, r.id, r.d, "M");
    const sum = await api<{ data: { shirts: Shirts & { summary: { label: string; confirmed: number; pending: number }[] }; registrations: { total: number; confirmed: number } } }>(
      "GET",
      `/api/v1/events/${r.id}/summary`,
      undefined,
      bearer(r.orgToken),
    );
    expect(sum.status).toBe(200);
    const mRow = sum.body.data.shirts.summary.find((x) => x.label === "M")!;
    expect(mRow.confirmed).toBe(2);
    expect(mRow.pending).toBe(0);
    expect(sum.body.data.registrations.total).toBe(2);
    const sizes = await api<{ data: { shirts: Shirts } }>("GET", `/api/v1/events/${r.id}/shirts`);
    expect(sizes.body.data.shirts.sizes.find((s) => s.label === "M")?.left).toBe(3);
    const denied = await api("GET", `/api/v1/events/${r.id}/summary`, undefined, bearer(a.body.data.token));
    expect(denied.status).toBe(403);
    await testDb().query("select 1");
  });

  it("ตั้งค่าเสื้อ: cutoff ต้องมีวัน; ไซซ์ซ้ำถูกปฏิเสธ", async () => {
    const org = await registerRunner({ email: "org@example.com", handle: "organizer" });
    const created = await createRace(org.body.data.token);
    const id = created.body.data.event.id;
    const noDate = await api("PUT", `/api/v1/events/${id}/shirts`, { mode: "cutoff", sizes: [{ label: "M", stock: null }] }, bearer(org.body.data.token));
    expect(noDate.status).toBe(400);
    const dup = await api("PUT", `/api/v1/events/${id}/shirts`, { mode: "limited", sizes: [{ label: "M", stock: 1 }, { label: "m", stock: 1 }] }, bearer(org.body.data.token));
    expect(dup.status).toBe(400);
  });
});
