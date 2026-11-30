import { beforeEach, describe, expect, it } from "vitest";
import { api, baseUrl, resetDb } from "./helpers";
import { bearer, lumpiniMeetup, registerRunner } from "./fixtures";

const tinyPng = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==", "base64");
type Sub = { id: number; status: string; distanceM: number; durationSec: number | null };
type Reg = { id: number; status: string };

async function virtualRun(opts: { cumulative?: boolean; targetM?: number; windowPast?: boolean; org?: string } = {}) {
  const h = opts.org ?? "organizer";
  const org = await registerRunner({ email: `${h}@example.com`, handle: h });
  const t = org.body.data.token;
  const now = Date.now();
  const from = opts.windowPast ? new Date(now - 10 * 86_400_000) : new Date(now - 86_400_000);
  const to = opts.windowPast ? new Date(now - 5 * 86_400_000) : new Date(now + 7 * 86_400_000);
  const created = await api<{ data: { event: { id: number; slug: string } } }>(
    "POST",
    "/api/v1/events",
    {
      ...lumpiniMeetup,
      type: "virtual",
      title: "Virtual 10K Challenge",
      startsAt: from.toISOString(),
      endsAt: to.toISOString(),
      registrationOpensAt: new Date(from.getTime() - 86_400_000).toISOString(),
      registrationClosesAt: to.toISOString(),
      virtual: { targetDistanceM: opts.targetM ?? 10000, cumulative: opts.cumulative ?? false },
    },
    bearer(t),
  );
  expect(created.status).toBe(201);
  const id = created.body.data.event.id;
  await api("POST", `/api/v1/events/${id}/publish`, undefined, bearer(t));
  return { id, orgToken: t };
}

async function submit(token: string, regId: number, distanceM: number, durationSec?: number) {
  const fd = new FormData();
  fd.append("photo", new Blob([new Uint8Array(tinyPng)], { type: "image/png" }), "watch.png");
  fd.append("distanceM", String(distanceM));
  if (durationSec) fd.append("durationSec", String(durationSec));
  const res = await fetch(`${baseUrl()}/api/v1/registrations/${regId}/submissions`, { method: "POST", headers: { authorization: `Bearer ${token}` }, body: fd });
  return { status: res.status, body: (await res.json()) as { data?: { submission: Sub }; error?: { code: string } } };
}

const review = (token: string, subId: number, outcome: "approve" | "reject", note?: string) =>
  api<{ data: { submission: Sub; recordCreated: boolean } } & { error?: { code: string } }>("POST", `/api/v1/submissions/${subId}/review`, { outcome, note }, bearer(token));

describe("Virtual Run", () => {
  beforeEach(resetDb);

  it("สมัครแล้วได้ BIB Virtual เรียงลำดับ V0001, V0002 + หน้า e-BIB เปิดได้ (ไม่มี QR รับของ)", async () => {
    const v = await virtualRun();
    const a = await registerRunner();
    const b = await registerRunner({ email: "b@example.com", handle: "bee" });
    const ra = await api<{ data: { registration: Reg & { bibNumber: string | null } } }>("POST", `/api/v1/events/${v.id}/registrations`, {}, bearer(a.body.data.token));
    const rb = await api<{ data: { registration: Reg & { bibNumber: string | null } } }>("POST", `/api/v1/events/${v.id}/registrations`, {}, bearer(b.body.data.token));
    expect(ra.body.data.registration.bibNumber).toBe("V0001");
    expect(rb.body.data.registration.bibNumber).toBe("V0002");
    const page = await fetch(`${baseUrl()}/registrations/${ra.body.data.registration.id}/ebib`, { headers: { cookie: `rk_session=${a.body.data.token}` } });
    expect(page.status).toBe(200);
    const html = await page.text();
    expect(html).toContain("V0001");
    expect(html).toContain("10K VIRTUAL");
    expect(html).not.toContain("crispEdges"); // ไม่มี QR
  });

  it("สมัครฟรี → ส่งหลักฐาน → ผู้จัดอนุมัติ → Verified Record ด้วยระยะ/เวลาที่ส่ง", async () => {
    const v = await virtualRun();
    const me = await registerRunner();
    const reg = await api<{ data: { registration: Reg } }>("POST", `/api/v1/events/${v.id}/registrations`, {}, bearer(me.body.data.token));
    expect(reg.body.data.registration.status).toBe("confirmed");
    const s = await submit(me.body.data.token, reg.body.data.registration.id, 10200, 3600);
    expect(s.status).toBe(201);
    expect(s.body.data!.submission.status).toBe("pending");

    const queue = await api<{ data: { submissions: Sub[] } }>("GET", `/api/v1/events/${v.id}/submissions?status=pending`, undefined, bearer(v.orgToken));
    expect(queue.body.data.submissions).toHaveLength(1);
    const ok = await review(v.orgToken, s.body.data!.submission.id, "approve");
    expect(ok.status).toBe(200);
    expect(ok.body.data.recordCreated).toBe(true);

    const prof = await api<{ data: { records: { source: string; distanceM: number; finishTimeSec: number | null; verified: boolean }[] } }>("GET", "/api/v1/runners/oat");
    expect(prof.body.data.records).toHaveLength(1);
    expect(prof.body.data.records[0]).toMatchObject({ source: "virtual_submission", distanceM: 10200, finishTimeSec: 3600, verified: true });
  });

  it("แบบสะสม: อนุมัติ 2 ครั้งถึงเป้าจึงเกิด record ครั้งเดียว", async () => {
    const v = await virtualRun({ cumulative: true, targetM: 10000 });
    const me = await registerRunner();
    const reg = await api<{ data: { registration: Reg } }>("POST", `/api/v1/events/${v.id}/registrations`, {}, bearer(me.body.data.token));
    const s1 = await submit(me.body.data.token, reg.body.data.registration.id, 6000, 2000);
    const s2 = await submit(me.body.data.token, reg.body.data.registration.id, 5000, 1800);
    const r1 = await review(v.orgToken, s1.body.data!.submission.id, "approve");
    expect(r1.body.data.recordCreated).toBe(false);
    let prof = await api<{ data: { records: unknown[] } }>("GET", "/api/v1/runners/oat");
    expect(prof.body.data.records).toHaveLength(0);
    const r2 = await review(v.orgToken, s2.body.data!.submission.id, "approve");
    expect(r2.body.data.recordCreated).toBe(true);
    prof = await api<{ data: { records: { distanceM: number; finishTimeSec: number }[] } }>("GET", "/api/v1/runners/oat");
    expect(prof.body.data.records).toHaveLength(1);
    expect((prof.body.data.records as { distanceM: number; finishTimeSec: number }[])[0]).toMatchObject({ distanceM: 11000, finishTimeSec: 3800 });
    const s3 = await submit(me.body.data.token, reg.body.data.registration.id, 3000);
    await review(v.orgToken, s3.body.data!.submission.id, "approve");
    prof = await api<{ data: { records: unknown[] } }>("GET", "/api/v1/runners/oat");
    expect(prof.body.data.records).toHaveLength(1);
  });

  it("ปฏิเสธพร้อมเหตุผล ส่งใหม่ได้; แบบระยะเดียวส่งได้ครั้งเดียวจนกว่าจะถูกปฏิเสธ", async () => {
    const v = await virtualRun();
    const me = await registerRunner();
    const reg = await api<{ data: { registration: Reg } }>("POST", `/api/v1/events/${v.id}/registrations`, {}, bearer(me.body.data.token));
    const s1 = await submit(me.body.data.token, reg.body.data.registration.id, 10000);
    const dup = await submit(me.body.data.token, reg.body.data.registration.id, 10000);
    expect(dup.status).toBe(409);
    const rej = await review(v.orgToken, s1.body.data!.submission.id, "reject", "ภาพไม่ชัด");
    expect(rej.body.data.submission.status).toBe("rejected");
    const noNote = await review(v.orgToken, s1.body.data!.submission.id, "reject");
    expect(noNote.status).toBe(409);
    const again = await submit(me.body.data.token, reg.body.data.registration.id, 10000);
    expect(again.status).toBe(201);
  });

  it("นอกช่วงเวลาส่งหลักฐาน / ไม่ได้สมัคร / ไม่ใช่ทีมงานตรวจ → ถูกปฏิเสธ", async () => {
    const v = await virtualRun({ windowPast: true });
    const me = await registerRunner();
    // งานปิดรับแล้ว (window past) → สมัครไม่ได้ด้วย
    const reg = await api<{ error: { code: string } }>("POST", `/api/v1/events/${v.id}/registrations`, {}, bearer(me.body.data.token));
    expect(reg.status).toBe(409);

    const v2 = await virtualRun({ org: "organizer2" });
    const other = await registerRunner({ email: "o@example.com", handle: "other" });
    const reg2 = await api<{ data: { registration: Reg } }>("POST", `/api/v1/events/${v2.id}/registrations`, {}, bearer(me.body.data.token));
    const notOwner = await submit(other.body.data.token, reg2.body.data.registration.id, 10000);
    expect(notOwner.status).toBe(404);
    const s = await submit(me.body.data.token, reg2.body.data.registration.id, 10000);
    const denied = await review(other.body.data.token, s.body.data!.submission.id, "approve");
    expect(denied.status).toBe(403);
  });
});
