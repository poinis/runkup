import { beforeEach, describe, expect, it } from "vitest";
import { parseCsv, parseStravaDate, readActivitiesCsv, trackFileName } from "@/lib/strava-export";
import { api, baseUrl, resetDb } from "./helpers";
import { bearer, registerRunner } from "./fixtures";

// หัวคอลัมน์จริงของ activities.csv (ย่อ) — มี "Distance" ซ้ำ: ตัวแรก กม. ตัวหลัง เมตร
const HEAD =
  "Activity ID,Activity Date,Activity Name,Activity Type,Activity Description,Elapsed Time,Distance,Max Heart Rate,Relative Effort,Commute,Activity Private Note,Activity Gear,Filename,Athlete Weight,Bike Weight,Elapsed Time,Moving Time,Distance,Max Speed";
const CSV = [
  HEAD,
  `11111,"Oct 25, 2026, 10:48:00 PM",Morning Run,Run,"เช้านี้ฟิน, ลมเย็น\nบรรทัดสอง ""คำพูด""",570,"2.11",160,20,false,,,activities/11111.gpx.gz,,,570,570,2110.5,4.1`,
  `22222,"Oct 26, 2026, 11:00:00 AM",Evening Ride,Ride,,3600,20.5,,,false,,,activities/22222.fit.gz,,,3600,3500,20500,10`,
  `33333,"Oct 27, 2026, 1:05:30 AM",Treadmill,Run,,1800,5.00,,,false,,,,,,1800,1795,5000.0,3.5`,
  `44444,"Oct 28, 2026, 6:00:00 AM",Lunch Walk,Walk,,1200,1.5,,,false,,,activities/44444.tcx,,,1200,1150,1500,1.5`,
].join("\n");

function sampleGpx(name = "Morning Run"): string {
  const start = Date.parse("2026-10-25T22:48:00Z");
  let body = "";
  for (let i = 0; i < 20; i++) body += `<trkpt lat="${(13.73 + i * 0.001).toFixed(6)}" lon="100.5418"><time>${new Date(start + i * 30000).toISOString()}</time></trkpt>`;
  return `<?xml version="1.0"?><gpx version="1.1" creator="Garmin Connect"><trk><name>${name}</name><trkseg>${body}</trkseg></trk></gpx>`;
}

async function importFile(token: string, fields: Record<string, string>, gpx?: string) {
  const fd = new FormData();
  for (const [k, v] of Object.entries(fields)) fd.append(k, v);
  if (gpx) fd.append("file", new Blob([gpx], { type: "application/gpx+xml" }), "11111.gpx");
  const res = await fetch(`${baseUrl()}/api/v1/me/activities/import`, { method: "POST", body: fd, headers: { authorization: `Bearer ${token}` } });
  return { status: res.status, body: (await res.json()) as { data?: { status: string; activity?: { id: number; source: string; visibility: string; title: string; distanceM: number; note: string | null } }; error?: { code: string } } };
}

describe("อ่านไฟล์ส่งออก Strava (activities.csv)", () => {
  it("CSV: ช่องที่มีจุลภาค/ขึ้นบรรทัด/เครื่องหมายคำพูด อ่านถูก", () => {
    const rows = parseCsv(CSV);
    expect(rows).toHaveLength(5);
    expect(rows[1][4]).toBe('เช้านี้ฟิน, ลมเย็น\nบรรทัดสอง "คำพูด"');
  });

  it("แปลงแถว: ประเภท, ระยะจากคอลัมน์เมตร, เวลาเคลื่อนที่, วันที่ UTC, ชื่อไฟล์", () => {
    const items = readActivitiesCsv(CSV);
    expect(items.map((i) => [i.stravaId, i.kind])).toEqual([
      ["11111", "run"],
      ["22222", "other"],
      ["33333", "run"],
      ["44444", "walk"],
    ]);
    const a = items[0];
    expect(a.distanceM).toBe(2111);
    expect(a.movingTimeSec).toBe(570);
    expect(a.startedAt).toBe("2026-10-25T22:48:00.000Z");
    expect(a.filename).toBe("activities/11111.gpx.gz");
    expect(a.note).toContain("ลมเย็น");
    expect(items[2].filename).toBeNull();
    expect(items[2].startedAt).toBe("2026-10-27T01:05:30.000Z");
    expect(parseStravaDate("Jan 1, 2026, 12:00:00 AM")).toBe("2026-01-01T00:00:00.000Z");
    expect(parseStravaDate("Jan 1, 2026, 12:30:00 PM")).toBe("2026-01-01T12:30:00.000Z");
    expect(trackFileName("activities/1.fit.gz")).toEqual({ name: "1.fit", gz: true });
    expect(trackFileName("activities/2.tcx")).toEqual({ name: "2.tcx", gz: false });
  });

  it("ไม่ใช่ไฟล์ Strava → แจ้งชัด", () => {
    expect(() => readActivitiesCsv("a,b\n1,2")).toThrow(/Strava/);
  });
});

describe("นำเข้าจาก Strava (API)", () => {
  beforeEach(resetDb);

  it("นำเข้าไฟล์: เป็นของ Strava ส่วนตัวโดยค่าเริ่ม ใช้ชื่อ/บันทึกจาก CSV; ซ้ำ = duplicate; check บอกว่ามีแล้ว", async () => {
    const t = (await registerRunner()).body.data.token;
    const r1 = await importFile(t, { stravaId: "11111", title: "Morning Run จาก CSV", note: "ลมเย็น" }, sampleGpx());
    expect(r1.status).toBe(201);
    expect(r1.body.data!.status).toBe("imported");
    expect(r1.body.data!.activity).toMatchObject({ source: "strava", visibility: "private", title: "Morning Run จาก CSV", note: "ลมเย็น" });

    const r2 = await importFile(t, { stravaId: "11111", visibility: "public" }, sampleGpx());
    expect(r2.status).toBe(200);
    expect(r2.body.data!.status).toBe("duplicate");

    const chk = await api<{ data: { existing: string[]; taken: string[] } }>("POST", "/api/v1/me/activities/import/check", { ids: ["11111", "33333"] }, bearer(t));
    expect(chk.body.data).toEqual({ existing: ["11111"], taken: [] });

    const list = await api<{ data: { activities: { title: string }[] } }>("GET", "/api/v1/me/activities", undefined, bearer(t));
    expect(list.body.data.activities).toHaveLength(1);
  });

  it("กิจกรรมไม่มีไฟล์ (กรอกเองบน Strava) นำเข้าจากระยะ/เวลา/วันที่; ข้อมูลไม่ครบ = 400; stravaId ผิด = 400", async () => {
    const t = (await registerRunner()).body.data.token;
    const ok = await importFile(t, { stravaId: "33333", title: "Treadmill", startedAt: "2026-10-27T01:05:30.000Z", distanceM: "5000", movingTimeSec: "1795", visibility: "public" });
    expect(ok.status).toBe(201);
    expect(ok.body.data!.activity).toMatchObject({ source: "strava", visibility: "public", distanceM: 5000 });
    expect((await importFile(t, { stravaId: "55555", title: "x" })).status).toBe(400);
    expect((await importFile(t, { stravaId: "abc", title: "x" }, sampleGpx())).status).toBe(400);
  });

  it("กิจกรรม Strava เดียวกันอยู่บัญชีอื่นแล้ว → 409 และ check บอกว่า taken", async () => {
    const a = (await registerRunner()).body.data.token;
    const b = (await registerRunner({ email: "b@example.com", handle: "bee" })).body.data.token;
    await importFile(a, { stravaId: "11111" }, sampleGpx());
    const r = await importFile(b, { stravaId: "11111" }, sampleGpx());
    expect(r.status).toBe(409);
    expect(r.body.error!.code).toBe("taken");
    const chk = await api<{ data: { existing: string[]; taken: string[] } }>("POST", "/api/v1/me/activities/import/check", { ids: ["11111"] }, bearer(b));
    expect(chk.body.data).toEqual({ existing: [], taken: ["11111"] });
    expect((await fetch(`${baseUrl()}/api/v1/me/activities/import`, { method: "POST", body: new FormData() })).status).toBe(401);
  });
});
