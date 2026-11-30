import { beforeEach, describe, expect, it } from "vitest";
import { api, baseUrl, resetDb } from "./helpers";
import { bearer, createRace, registerRunner } from "./fixtures";

const PNG = Uint8Array.from(Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64"));
type Lm = { id: number; name: string; icon: string; color: string; lng: number; lat: number; photoUrl: string | null; hold: number; play: boolean; credit: string | null; creditUrl: string | null };

async function setup() {
  const t = (await registerRunner({ email: "org@example.com", handle: "organizer" })).body.data.token;
  const id = (await createRace(t)).body.data.event.id;
  await api("POST", `/api/v1/ops/events/${id}/enable`, undefined, bearer(t));
  const ctl = (await registerRunner({ email: "c@example.com", handle: "ctl" })).body.data.token;
  await api("POST", `/api/v1/events/${id}/roles`, { handle: "ctl", role: "controller" }, bearer(t));
  return { id, t, ctl };
}

describe("Ops Room — แลนด์มาร์ก", () => {
  beforeEach(resetDb);

  it("ปัก/แก้/ย้าย/ลบ เฉพาะผู้จัด; ค่าตั้งต้นหยุดโชว์ 6 วิ; ตรวจลิงก์เครดิต", async () => {
    const s = await setup();
    expect((await api("POST", `/api/v1/ops/events/${s.id}/landmarks`, { name: "วัด", lng: 100.5, lat: 13.7 }, bearer(s.ctl))).status).toBe(403);
    const c = await api<{ data: { landmark: Lm } }>("POST", `/api/v1/ops/events/${s.id}/landmarks`, { name: "วัดอรุณ", lng: 100.48876543, lat: 13.7437 }, bearer(s.t));
    expect(c.status).toBe(201);
    expect(c.body.data.landmark).toMatchObject({ name: "วัดอรุณ", icon: "📍", color: "#7c3aed", hold: 6, play: true, lng: 100.488765, photoUrl: null });
    const lid = c.body.data.landmark.id;

    expect((await api("PATCH", `/api/v1/ops/events/${s.id}/landmarks/${lid}`, { creditUrl: "javascript:alert(1)" }, bearer(s.t))).status).toBe(400);
    expect((await api("PATCH", `/api/v1/ops/events/${s.id}/landmarks/${lid}`, { hold: 99 }, bearer(s.t))).status).toBe(400);
    const u = await api<{ data: { landmark: Lm } }>("PATCH", `/api/v1/ops/events/${s.id}/landmarks/${lid}`, { icon: "🛕", color: "#DB2777", hold: 10, play: false, credit: "Wikimedia", creditUrl: "https://commons.wikimedia.org/" }, bearer(s.t));
    expect(u.body.data.landmark).toMatchObject({ icon: "🛕", color: "#db2777", hold: 10, play: false, credit: "Wikimedia", name: "วัดอรุณ" });
    const mv = await api<{ data: { landmark: Lm } }>("PATCH", `/api/v1/ops/events/${s.id}/landmarks/${lid}`, { lng: 100.49, lat: 13.744 }, bearer(s.t));
    expect(mv.body.data.landmark).toMatchObject({ lng: 100.49, lat: 13.744, hold: 10 });

    // ผู้ควบคุมดูได้ แก้ไม่ได้
    expect((await api<{ data: { landmarks: Lm[] } }>("GET", `/api/v1/ops/events/${s.id}/landmarks`, undefined, bearer(s.ctl))).body.data.landmarks).toHaveLength(1);
    expect((await api("DELETE", `/api/v1/ops/events/${s.id}/landmarks/${lid}`, undefined, bearer(s.ctl))).status).toBe(403);
    expect((await api("DELETE", `/api/v1/ops/events/${s.id}/landmarks/${lid}`, undefined, bearer(s.t))).status).toBe(200);
    expect((await api<{ data: { landmarks: Lm[] } }>("GET", `/api/v1/ops/events/${s.id}/landmarks`, undefined, bearer(s.t))).body.data.landmarks).toHaveLength(0);
  });

  it("รูปแลนด์มาร์กเปิดได้สาธารณะ และอยู่ในหน้านำเสนอ/ลิงก์สาธารณะ", async () => {
    const s = await setup();
    const lid = (await api<{ data: { landmark: Lm } }>("POST", `/api/v1/ops/events/${s.id}/landmarks`, { name: "สะพานพระราม 8", lng: 100.5, lat: 13.77 }, bearer(s.t))).body.data.landmark.id;
    const fd = new FormData();
    fd.append("photo", new Blob([PNG as BlobPart], { type: "image/png" }), "p.png");
    const up = await fetch(`${baseUrl()}/api/v1/ops/events/${s.id}/landmarks/${lid}/photo`, { method: "POST", body: fd, headers: bearer(s.t).headers });
    expect(up.status).toBe(200);
    const photoUrl = ((await up.json()) as { data: { landmark: Lm } }).data.landmark.photoUrl!;
    expect(photoUrl).toMatch(new RegExp(`^/api/v1/files/landmarks/${s.id}/`));
    expect((await fetch(`${baseUrl()}${photoUrl}`)).status).toBe(200); // ไม่ต้องล็อกอิน

    const pres = await api<{ data: { landmarks: Lm[] } }>("GET", `/api/v1/ops/events/${s.id}/present`, undefined, bearer(s.t));
    expect(pres.body.data.landmarks.map((l) => l.name)).toEqual(["สะพานพระราม 8"]);
    const token = (await api<{ data: { token: string } }>("POST", `/api/v1/ops/events/${s.id}/public-link`, { enable: true }, bearer(s.t))).body.data.token;
    const pub = await api<{ data: { landmarks: Lm[] } }>("GET", `/api/v1/ops/public/${token}`);
    expect(pub.body.data.landmarks).toHaveLength(1);

    // ลบรูป → ไฟล์เดิมเปิดไม่ได้
    await api("DELETE", `/api/v1/ops/events/${s.id}/landmarks/${lid}/photo`, undefined, bearer(s.t));
    expect((await fetch(`${baseUrl()}${photoUrl}`)).status).toBe(404);
    expect((await fetch(`${baseUrl()}/api/v1/files/landmarks/${s.id}/nope.png`)).status).toBe(404);
  });
});
