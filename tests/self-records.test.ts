import { beforeEach, describe, expect, it } from "vitest";
import { api, baseUrl, resetDb } from "./helpers";
import { bearer, registerRunner } from "./fixtures";

type Rec = { id: number; source: string; verified: boolean; distanceM: number; eventTitle: string; date: string; finishTimeSec: number | null; photoPaths: string[] };
type Stats = { eventCount: number; verifiedCount: number; totalDistanceM: number; verifiedDistanceM: number; pbs: { [k: string]: number } };

const sample = { eventTitle: "Bangkok Marathon 2025", date: "2025-11-16", distanceM: 42195, finishTimeSec: 4 * 3600 + 25 * 60, note: "ครั้งแรก" };

// PNG 1x1 สำหรับทดสอบอัปโหลด
const tinyPng = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==", "base64");

async function uploadPhoto(token: string, recordId: number, name = "medal.png", bytes: Buffer = tinyPng, type = "image/png") {
  const fd = new FormData();
  fd.append("photo", new Blob([new Uint8Array(bytes)], { type }), name);
  const res = await fetch(`${baseUrl()}/api/v1/me/records/${recordId}/photos`, { method: "POST", headers: { authorization: `Bearer ${token}` }, body: fd });
  return { status: res.status, body: (await res.json()) as { data?: { record: Rec }; error?: { code: string } } };
}

describe("Self-reported Record", () => {
  beforeEach(resetDb);

  it("เพิ่มประวัติเอง → ปรากฏในโปรไฟล์เป็น 'ยังไม่ยืนยัน' และสถิติแยก verified/รวม", async () => {
    const me = await registerRunner();
    const t = me.body.data.token;
    const res = await api<{ data: { record: Rec } }>("POST", "/api/v1/me/records", sample, bearer(t));
    expect(res.status).toBe(201);
    expect(res.body.data.record.source).toBe("self_reported");
    expect(res.body.data.record.verified).toBe(false);

    const prof = await api<{ data: { stats: Stats; records: Rec[] } }>("GET", "/api/v1/runners/oat");
    expect(prof.body.data.records).toHaveLength(1);
    expect(prof.body.data.stats.eventCount).toBe(1);
    expect(prof.body.data.stats.verifiedCount).toBe(0);
    expect(prof.body.data.stats.totalDistanceM).toBe(42195);
    expect(prof.body.data.stats.verifiedDistanceM).toBe(0);
    // PB นับเฉพาะ verified → ยังไม่มี
    expect(prof.body.data.stats.pbs).toEqual({});
  });

  it("แก้ไขและลบประวัติของตัวเองได้", async () => {
    const me = await registerRunner();
    const t = me.body.data.token;
    const created = await api<{ data: { record: Rec } }>("POST", "/api/v1/me/records", sample, bearer(t));
    const id = created.body.data.record.id;
    const patched = await api<{ data: { record: Rec } }>("PATCH", `/api/v1/me/records/${id}`, { distanceM: 42200, finishTimeSec: 15000 }, bearer(t));
    expect(patched.status).toBe(200);
    expect(patched.body.data.record.distanceM).toBe(42200);
    expect(patched.body.data.record.finishTimeSec).toBe(15000);
    const del = await api("DELETE", `/api/v1/me/records/${id}`, undefined, bearer(t));
    expect(del.status).toBe(200);
    const mine = await api<{ data: { records: Rec[] } }>("GET", "/api/v1/me/records", undefined, bearer(t));
    expect(mine.body.data.records).toEqual([]);
  });

  it("แก้/ลบของคนอื่นไม่ได้ (404) และข้อมูลไม่ครบ 400", async () => {
    const a = await registerRunner();
    const b = await registerRunner({ email: "b@example.com", handle: "bee" });
    const created = await api<{ data: { record: Rec } }>("POST", "/api/v1/me/records", sample, bearer(a.body.data.token));
    const id = created.body.data.record.id;
    const patch = await api("PATCH", `/api/v1/me/records/${id}`, { distanceM: 1 }, bearer(b.body.data.token));
    expect(patch.status).toBe(404);
    const del = await api("DELETE", `/api/v1/me/records/${id}`, undefined, bearer(b.body.data.token));
    expect(del.status).toBe(404);
    const bad = await api<{ error: { code: string } }>("POST", "/api/v1/me/records", { ...sample, date: "16/11/2025" }, bearer(a.body.data.token));
    expect(bad.status).toBe(400);
  });

  it("อัปโหลดรูปได้หลายรูป ดูรูปได้เมื่อโปรไฟล์สาธารณะ และลบรูปได้", async () => {
    const me = await registerRunner();
    const t = me.body.data.token;
    const created = await api<{ data: { record: Rec } }>("POST", "/api/v1/me/records", sample, bearer(t));
    const id = created.body.data.record.id;
    const up1 = await uploadPhoto(t, id, "bib.png");
    expect(up1.status).toBe(201);
    const up2 = await uploadPhoto(t, id, "medal.png");
    expect(up2.body.data?.record.photoPaths).toHaveLength(2);

    const path = up2.body.data!.record.photoPaths[0];
    const img = await fetch(`${baseUrl()}${path}`);
    expect(img.status).toBe(200);
    expect(img.headers.get("content-type")).toContain("image/png");

    const del = await api<{ data: { record: Rec } }>("DELETE", `/api/v1/me/records/${id}/photos`, { path }, bearer(t));
    expect(del.body.data.record.photoPaths).toHaveLength(1);
    const gone = await fetch(`${baseUrl()}${path}`);
    expect(gone.status).toBe(404);
  });

  it("ไฟล์ที่ไม่ใช่รูปถูกปฏิเสธ", async () => {
    const me = await registerRunner();
    const t = me.body.data.token;
    const created = await api<{ data: { record: Rec } }>("POST", "/api/v1/me/records", sample, bearer(t));
    const res = await uploadPhoto(t, created.body.data.record.id, "x.txt", Buffer.from("hello"), "text/plain");
    expect(res.status).toBe(400);
  });

  it("รูปของโปรไฟล์ที่ซ่อนดูไม่ได้โดยคนอื่น แต่เจ้าของดูได้", async () => {
    const me = await registerRunner();
    const t = me.body.data.token;
    const created = await api<{ data: { record: Rec } }>("POST", "/api/v1/me/records", sample, bearer(t));
    const up = await uploadPhoto(t, created.body.data.record.id);
    const path = up.body.data!.record.photoPaths[0];
    await api("PATCH", "/api/v1/me", { profileHidden: true }, bearer(t));
    const anon = await fetch(`${baseUrl()}${path}`);
    expect(anon.status).toBe(404);
    const owner = await fetch(`${baseUrl()}${path}`, { headers: { authorization: `Bearer ${t}` } });
    expect(owner.status).toBe(200);
  });
});
