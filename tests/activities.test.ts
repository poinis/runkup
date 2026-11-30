import { beforeEach, describe, expect, it } from "vitest";
import { api, baseUrl, resetDb } from "./helpers";
import { bearer, registerRunner } from "./fixtures";

// GPX ตัวอย่าง: วิ่งไปทางเหนือตรง ๆ 20 จุด ห่างกัน ~111 ม. ทุก 30 วินาที (≈2.1 กม. ใน 9:30, เพซ ~4:30)
function sampleGpx(points = 20, stepSec = 30): string {
  const start = Date.parse("2026-10-25T22:48:00Z"); // 05:48 ไทย
  let body = "";
  for (let i = 0; i < points; i++) {
    const lat = (13.73 + i * 0.001).toFixed(6);
    const t = new Date(start + i * stepSec * 1000).toISOString();
    body += `<trkpt lat="${lat}" lon="100.5418"><ele>${10 + (i % 4)}</ele><time>${t}</time><extensions><gpxtpx:TrackPointExtension><gpxtpx:hr>${140 + i}</gpxtpx:hr></gpxtpx:TrackPointExtension></extensions></trkpt>`;
  }
  return `<?xml version="1.0"?><gpx version="1.1" creator="Garmin Connect"><trk><name>Morning Run</name><trkseg>${body}</trkseg></trk></gpx>`;
}

function sampleTcx(): string {
  const start = Date.parse("2026-10-26T11:00:00Z");
  let tp = "";
  for (let i = 0; i < 12; i++) {
    tp += `<Trackpoint><Time>${new Date(start + i * 60000).toISOString()}</Time><Position><LatitudeDegrees>${(13.7 + i * 0.002).toFixed(6)}</LatitudeDegrees><LongitudeDegrees>100.5</LongitudeDegrees></Position><DistanceMeters>${i * 222}</DistanceMeters><HeartRateBpm><Value>150</Value></HeartRateBpm></Trackpoint>`;
  }
  return `<?xml version="1.0"?><TrainingCenterDatabase><Activities><Activity Sport="Running"><Lap><Calories>210</Calories><Track>${tp}</Track></Lap><Creator><Name>Forerunner 255</Name></Creator></Activity></Activities></TrainingCenterDatabase>`;
}

type Activity = {
  id: number;
  title: string;
  source: string;
  visibility: string;
  distanceM: number;
  movingTimeSec: number;
  paceSecPerKm: number | null;
  elevationGainM: number | null;
  avgHr: number | null;
  device: string | null;
  hasTrack: boolean;
  coordinates?: [number, number][];
  splits?: { km: number; sec: number; partialM?: number }[];
  photoUrls: string[];
};

async function uploadTrack(token: string, content: string, filename: string, extra: Record<string, string> = {}) {
  const fd = new FormData();
  fd.append("file", new Blob([content], { type: "application/octet-stream" }), filename);
  for (const [k, v] of Object.entries(extra)) fd.append(k, v);
  const res = await fetch(`${baseUrl()}/api/v1/me/activities`, { method: "POST", headers: { authorization: `Bearer ${token}` }, body: fd });
  return { status: res.status, body: (await res.json()) as { data?: { activity: Activity }; error?: { code: string; message: string } } };
}

describe("การซ้อม (Activity) — แยกจากผลแข่ง", () => {
  beforeEach(resetDb);

  it("อัปโหลด GPX → คำนวณระยะ/เวลา/เพซ/ความชัน/หัวใจ/เส้นทาง/เพซต่อกิโล และตั้งชื่อจากไฟล์", async () => {
    const me = await registerRunner();
    const t = me.body.data.token;
    const up = await uploadTrack(t, sampleGpx(), "morning.gpx");
    expect(up.status).toBe(201);
    const a = up.body.data!.activity;
    expect(a.source).toBe("gpx");
    expect(a.title).toBe("Morning Run");
    expect(a.device).toBe("Garmin Connect");
    expect(a.distanceM).toBeGreaterThan(2000);
    expect(a.distanceM).toBeLessThan(2200);
    expect(a.movingTimeSec).toBe(19 * 30);
    expect(a.paceSecPerKm).toBeGreaterThan(240);
    expect(a.paceSecPerKm).toBeLessThan(300);
    expect(a.avgHr).toBeGreaterThan(140);
    expect(a.elevationGainM).toBeGreaterThan(0);
    expect(a.hasTrack).toBe(true);
    expect(a.coordinates!.length).toBe(20);
    expect(a.splits!.length).toBe(3); // 2 กิโลเต็ม + เศษ
    expect(a.splits![0].km).toBe(1);
    expect(a.splits![2].partialM).toBeGreaterThan(50);
  });

  it("อัปโหลด TCX ใช้ระยะจากนาฬิกา + แคลอรี + ชื่ออุปกรณ์; ตั้งชื่อเองได้", async () => {
    const me = await registerRunner();
    const up = await uploadTrack(me.body.data.token, sampleTcx(), "run.tcx", { title: "วิ่งเย็น สวนรถไฟ", visibility: "private" });
    expect(up.status).toBe(201);
    const a = up.body.data!.activity;
    expect(a.source).toBe("tcx");
    expect(a.title).toBe("วิ่งเย็น สวนรถไฟ");
    expect(a.visibility).toBe("private");
    expect(a.distanceM).toBe(11 * 222);
    expect(a.device).toBe("Forerunner 255");
  });

  it("ไฟล์ไม่รู้จัก / ไม่มีจุด GPS → 400", async () => {
    const me = await registerRunner();
    const bad = await uploadTrack(me.body.data.token, "hello world", "notes.txt");
    expect(bad.status).toBe(400);
    const empty = await uploadTrack(me.body.data.token, `<gpx><trk><trkseg></trkseg></trk></gpx>`, "empty.gpx");
    expect(empty.status).toBe(400);
  });

  it("กรอกเอง → บันทึกได้; ไม่กระทบ PB ของประวัติแข่ง", async () => {
    const me = await registerRunner();
    const t = me.body.data.token;
    const res = await api<{ data: { activity: Activity } }>(
      "POST",
      "/api/v1/me/activities",
      { title: "วิ่งรอบหมู่บ้าน", startedAt: "2026-10-27T23:00:00.000Z", distanceM: 5000, movingTimeSec: 1500 },
      bearer(t),
    );
    expect(res.status).toBe(201);
    expect(res.body.data.activity.source).toBe("manual");
    expect(res.body.data.activity.paceSecPerKm).toBe(300);
    expect(res.body.data.activity.hasTrack).toBe(false);

    const recs = await api<{ data: { stats: { pbs: Record<string, number>; eventCount: number } } }>("GET", "/api/v1/me/records", undefined, bearer(t));
    expect(recs.body.data.stats.eventCount).toBe(0);
    expect(recs.body.data.stats.pbs).toEqual({});
  });

  it("รายการของฉัน + สรุปสัปดาห์; โปรไฟล์สาธารณะเห็นเฉพาะ public; เจ้าของแก้/ลบได้ คนอื่นไม่ได้", async () => {
    const me = await registerRunner();
    const other = await registerRunner({ email: "b@example.com", handle: "bee" });
    const t = me.body.data.token;
    const now = new Date();
    await api("POST", "/api/v1/me/activities", { title: "วันนี้", startedAt: now.toISOString(), distanceM: 8000, movingTimeSec: 2400 }, bearer(t));
    const priv = await api<{ data: { activity: Activity } }>(
      "POST",
      "/api/v1/me/activities",
      { title: "ลับ", startedAt: now.toISOString(), distanceM: 3000, movingTimeSec: 900, visibility: "private" },
      bearer(t),
    );

    const mine = await api<{ data: { activities: Activity[]; week: { totalM: number; count: number; days: unknown[] }; totals: { count: number; totalM: number } } }>(
      "GET",
      "/api/v1/me/activities",
      undefined,
      bearer(t),
    );
    expect(mine.body.data.activities.length).toBe(2);
    expect(mine.body.data.week.days.length).toBe(7);
    expect(mine.body.data.week.totalM).toBe(11000);
    expect(mine.body.data.totals).toEqual({ count: 2, totalM: 11000 });

    const pub = await api<{ data: { activities: Activity[]; week: { totalM: number }; totals: { count: number } } }>("GET", "/api/v1/runners/oat/activities");
    expect(pub.body.data.activities.map((a) => a.title)).toEqual(["วันนี้"]);
    expect(pub.body.data.week.totalM).toBe(8000);
    expect(pub.body.data.totals.count).toBe(1);

    const id = priv.body.data.activity.id;
    expect((await api("GET", `/api/v1/activities/${id}`)).status).toBe(404);
    expect((await api("GET", `/api/v1/activities/${id}`, undefined, bearer(other.body.data.token))).status).toBe(404);
    expect((await api("GET", `/api/v1/activities/${id}`, undefined, bearer(t))).status).toBe(200);

    expect((await api("PATCH", `/api/v1/activities/${id}`, { title: "x" }, bearer(other.body.data.token))).status).toBe(403);
    const patched = await api<{ data: { activity: Activity } }>("PATCH", `/api/v1/activities/${id}`, { visibility: "public", title: "เปิดแล้ว" }, bearer(t));
    expect(patched.body.data.activity.title).toBe("เปิดแล้ว");
    expect((await api("GET", `/api/v1/activities/${id}`)).status).toBe(200);

    expect((await api("DELETE", `/api/v1/activities/${id}`, undefined, bearer(other.body.data.token))).status).toBe(403);
    expect((await api("DELETE", `/api/v1/activities/${id}`, undefined, bearer(t))).status).toBe(200);
    expect((await api("GET", `/api/v1/activities/${id}`, undefined, bearer(t))).status).toBe(404);
  });

  it("รูปของการซ้อม: เพิ่ม/เปิดดู/ลบ ตามสิทธิ์", async () => {
    const me = await registerRunner();
    const t = me.body.data.token;
    const created = await api<{ data: { activity: Activity } }>("POST", "/api/v1/me/activities", { title: "a", startedAt: new Date().toISOString(), distanceM: 1000, movingTimeSec: 300 }, bearer(t));
    const id = created.body.data.activity.id;
    const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==", "base64");
    const fd = new FormData();
    fd.append("photo", new Blob([new Uint8Array(png)], { type: "image/png" }), "p.png");
    const up = await fetch(`${baseUrl()}/api/v1/activities/${id}/photos`, { method: "POST", headers: { authorization: `Bearer ${t}` }, body: fd });
    expect(up.status).toBe(201);
    const url = ((await up.json()) as { data: { activity: Activity } }).data.activity.photoUrls[0];
    expect(url).toMatch(/^\/api\/v1\/files\/activities\//);
    expect((await fetch(`${baseUrl()}${url}`)).status).toBe(200); // public activity → เปิดได้ไม่ต้องล็อกอิน

    await api("PATCH", `/api/v1/activities/${id}`, { visibility: "private" }, bearer(t));
    expect((await fetch(`${baseUrl()}${url}`)).status).toBe(404);
    expect((await fetch(`${baseUrl()}${url}`, { headers: { authorization: `Bearer ${t}` } })).status).toBe(200);

    const del = await api<{ data: { activity: Activity } }>("DELETE", `/api/v1/activities/${id}/photos`, { url }, bearer(t));
    expect(del.body.data.activity.photoUrls).toEqual([]);
  });
});
