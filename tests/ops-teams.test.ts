import { beforeEach, describe, expect, it } from "vitest";
import { api, baseUrl, resetDb } from "./helpers";
import { bearer, createRace, publish, registerRunner, setDistances } from "./fixtures";

const PNG = Uint8Array.from(Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64"));
type App = { id: number; status: string; teamName: string | null; canManage: boolean; score?: number | null; bank?: unknown; slipUrl?: string | null; runner: { name: string; phone: string | null } };

async function setup() {
  const org = (await registerRunner({ email: "org@example.com", handle: "organizer" })).body.data.token;
  const id = (await createRace(org, { title: "งานใหญ่" })).body.data.event.id;
  await setDistances(org, id, [{ label: "10K", distanceM: 10000, price: 0, quota: 100 }]);
  await publish(org, id);
  await api("POST", `/api/v1/ops/events/${id}/enable`, undefined, bearer(org));
  const w1 = (await api<{ data: { station: { id: number } } }>("POST", `/api/v1/ops/events/${id}/stations`, { kind: "water", lng: 100.5, lat: 13.7, needCount: 5, openVolunteer: true }, bearer(org))).body.data.station.id;
  const p1 = (await api<{ data: { station: { id: number } } }>("POST", `/api/v1/ops/events/${id}/stations`, { kind: "traffic", lng: 100.51, lat: 13.7 }, bearer(org))).body.data.station.id;
  await api("PUT", `/api/v1/ops/events/${id}/volunteers`, { open: true }, bearer(org));
  const lead = (await registerRunner({ email: "m@example.com", handle: "montira" })).body.data.token;
  const staff = (await registerRunner({ email: "s@example.com", handle: "teamstaff" })).body.data.token;
  const vol = (await registerRunner({ email: "v@example.com", handle: "vol1", fullName: "อาสา หนึ่ง" })).body.data.token;
  const team = (await api<{ data: { team: { id: number } } }>("POST", "/api/v1/ops/teams", { name: "ทีมอาสา Montira" }, bearer(lead))).body.data.team.id;
  return { id, org, w1, p1, lead, staff, vol, team };
}
const tbase = (s: { team: number; id: number }) => `/api/v1/ops/teams/${s.team}/events/${s.id}/volunteers`;

describe("Ops Room — ทีมอาสาแยกหน่วย", () => {
  beforeEach(resetDb);

  it("ผูกด้วยรหัสเชิญ → ใบสมัครไปที่ทีม; ผู้จัดเห็นแค่ชื่อ/สถานะ จัดการไม่ได้; ทีมจัดการได้", async () => {
    const s = await setup();
    // หัวหน้าทีมเพิ่มทีมงาน; ทีมงานผูกงานไม่ได้ (เฉพาะหัวหน้า)
    expect((await api("POST", `/api/v1/ops/teams/${s.team}/members`, { handle: "@teamstaff" }, bearer(s.lead))).status).toBe(201);
    const code = (await api<{ data: { code: string } }>("POST", `/api/v1/ops/events/${s.id}/team-invite`, undefined, bearer(s.org))).body.data.code;
    expect(code).toMatch(/^[A-Z2-9]{6}$/);
    expect((await api("POST", `/api/v1/ops/teams/${s.team}/join`, { code }, bearer(s.staff))).status).toBe(403);
    expect((await api("POST", `/api/v1/ops/teams/${s.team}/join`, { code: "ZZZZZZ" }, bearer(s.lead))).status).toBe(404);
    expect((await api("POST", `/api/v1/ops/teams/${s.team}/join`, { code: code.toLowerCase() }, bearer(s.lead))).status).toBe(200);

    const pub = await api<{ data: { teams: { name: string }[] } }>("GET", `/api/v1/events/${s.id}/volunteer`);
    expect(pub.body.data.teams.map((t) => t.name)).toEqual(["ทีมอาสา Montira"]);
    const a = await api<{ data: { id: number; status: string } }>("POST", `/api/v1/events/${s.id}/volunteer`, { prefs: [s.w1] }, bearer(s.vol));
    expect(a.body.data.status).toBe("pending");

    // ผู้จัด: เห็นว่าทีมดูแล ไม่มีเงิน/คะแนน และอนุมัติไม่ได้
    const org = (await api<{ data: { applications: App[]; teams: { name: string }[] } }>("GET", `/api/v1/ops/events/${s.id}/volunteers`, undefined, bearer(s.org))).body.data;
    expect(org.teams.map((t) => t.name)).toEqual(["ทีมอาสา Montira"]);
    expect(org.applications[0]).toMatchObject({ teamName: "ทีมอาสา Montira", canManage: false, runner: { name: "อาสา หนึ่ง" } });
    expect(org.applications[0].score).toBeUndefined();
    const deny = await api<{ error: { code: string } }>("PATCH", `/api/v1/ops/events/${s.id}/volunteers/${a.body.data.id}`, { action: "approve", stationId: s.w1 }, bearer(s.org));
    expect(deny.status).toBe(403);
    expect(deny.body.error.code).toBe("team_managed");

    // ทีมงาน: เห็นและยืนยันได้ แต่ลงได้เฉพาะจุดที่เปิดรับอาสา
    const tv = (await api<{ data: { applications: App[] } }>("GET", tbase(s), undefined, bearer(s.staff))).body.data;
    expect(tv.applications[0]).toMatchObject({ canManage: true, status: "pending" });
    expect((await api("PATCH", `${tbase(s)}/${a.body.data.id}`, { action: "approve", stationId: s.p1 }, bearer(s.staff))).status).toBe(404);
    expect((await api("PATCH", `${tbase(s)}/${a.body.data.id}`, { action: "approve", stationId: s.w1 }, bearer(s.staff))).status).toBe(200);
    const crew = (await api<{ data: { crew: { name: string; unit: string | null; stationId: number }[] } }>("GET", `/api/v1/ops/events/${s.id}/crew`, undefined, bearer(s.org))).body.data.crew;
    expect(crew).toEqual([expect.objectContaining({ name: "อาสา หนึ่ง", unit: "ทีมอาสา Montira", stationId: s.w1 })]);

    // คลัง: เข้าคลังของทีม ไม่ใช่คลังของผู้จัด
    const tpool = (await api<{ data: { pool: { status: string }[] } }>("GET", `/api/v1/ops/teams/${s.team}/pool`, undefined, bearer(s.staff))).body.data.pool;
    expect(tpool.map((p) => p.status)).toEqual(["approved"]);
    expect((await api<{ data: { pool: unknown[] } }>("GET", "/api/v1/ops/pool", undefined, bearer(s.org))).body.data.pool).toEqual([]);

    // คนนอกทีม / งานที่ไม่ได้ผูก = ไม่พบ
    expect((await api("GET", tbase(s), undefined, bearer(s.org))).status).toBe(404);
    expect((await api("GET", `/api/v1/ops/teams/${s.team}`, undefined, bearer(s.vol))).status).toBe(404);
   }, 120_000); // เปิดหลายหน้าที่ต้องคอมไพล์ครั้งแรกใน next dev

  it("เงินของทีม: บัญชี/QR/สลิป ทีมเห็น ผู้จัดไม่เห็น; หลายทีมต้องเลือกทีม; ผู้จัดยกเลิกผูกแล้วทีมเข้าไม่ได้", async () => {
    const s = await setup();
    const code = (await api<{ data: { code: string } }>("POST", `/api/v1/ops/events/${s.id}/team-invite`, undefined, bearer(s.org))).body.data.code;
    await api("POST", `/api/v1/ops/teams/${s.team}/join`, { code }, bearer(s.lead));
    const lead2 = (await registerRunner({ email: "t2@example.com", handle: "team2lead" })).body.data.token;
    const team2 = (await api<{ data: { team: { id: number } } }>("POST", "/api/v1/ops/teams", { name: "ทีมสอง" }, bearer(lead2))).body.data.team.id;
    await api("POST", `/api/v1/ops/teams/${team2}/join`, { code }, bearer(lead2));

    await api("PUT", "/api/v1/me/bank", { name: "กสิกรไทย", account: "1112223334", holder: "อาสา หนึ่ง" }, bearer(s.vol));
    const fd = new FormData();
    fd.append("qr", new Blob([PNG as BlobPart], { type: "image/png" }), "qr.png");
    const qrUrl = ((await (await fetch(`${baseUrl()}/api/v1/me/bank`, { method: "POST", body: fd, headers: bearer(s.vol).headers })).json()) as { data: { bank: { qrUrl: string } } }).data.bank.qrUrl;

    expect((await api<{ error: { code: string } }>("POST", `/api/v1/events/${s.id}/volunteer`, { prefs: [s.w1] }, bearer(s.vol))).body.error.code).toBe("pick_team");
    const a = await api<{ data: { id: number } }>("POST", `/api/v1/events/${s.id}/volunteer`, { prefs: [s.w1], teamId: s.team }, bearer(s.vol));
    await api("PATCH", `${tbase(s)}/${a.body.data.id}`, { action: "approve", stationId: s.w1 }, bearer(s.lead));
    // ทีมสองไม่เห็นใบสมัครของทีมแรก
    expect((await api<{ data: { applications: unknown[] } }>("GET", `/api/v1/ops/teams/${team2}/events/${s.id}/volunteers`, undefined, bearer(lead2))).body.data.applications).toEqual([]);

    await api("PATCH", `${tbase(s)}/${a.body.data.id}`, { action: "rate", score: 5, payAmount: 400 }, bearer(s.lead));
    const slip = new FormData();
    slip.append("slip", new Blob([PNG as BlobPart], { type: "image/png" }), "s.png");
    expect((await fetch(`${baseUrl()}${tbase(s)}/${a.body.data.id}`, { method: "POST", body: slip, headers: bearer(s.lead).headers })).status).toBe(200);
    const tv = (await api<{ data: { applications: App[] } }>("GET", tbase(s), undefined, bearer(s.lead))).body.data.applications[0];
    expect(tv).toMatchObject({ score: 5, bank: { account: "1112223334" } });
    expect(tv.slipUrl).toMatch(new RegExp(`/api/v1/files/opsteam/${s.team}/`));

    // ไฟล์: ทีมเห็น อาสาเห็นสลิปตัวเอง ผู้จัดไม่เห็นทั้งสลิปและ QR
    expect((await fetch(`${baseUrl()}${tv.slipUrl}`, { headers: bearer(s.lead).headers })).status).toBe(200);
    expect((await fetch(`${baseUrl()}${tv.slipUrl}`, { headers: bearer(s.vol).headers })).status).toBe(200);
    expect((await fetch(`${baseUrl()}${tv.slipUrl}`, { headers: bearer(s.org).headers })).status).toBe(404);
    expect((await fetch(`${baseUrl()}${qrUrl}`, { headers: bearer(s.lead).headers })).status).toBe(200);
    expect((await fetch(`${baseUrl()}${qrUrl}`, { headers: bearer(s.org).headers })).status).toBe(404);
    const orgView = (await api<{ data: { applications: App[] } }>("GET", `/api/v1/ops/events/${s.id}/volunteers`, undefined, bearer(s.org))).body.data.applications[0];
    expect(JSON.stringify(orgView)).not.toContain("1112223334");
    expect(JSON.stringify(orgView)).not.toContain("opsteam");

    // ผู้จัดยกเลิกผูกทีมแรก → ทีมเข้าไม่ได้ แต่อาสายังเป็นทีมงานในงาน
    expect((await api("DELETE", `/api/v1/ops/events/${s.id}/teams/${s.team}`, undefined, bearer(s.org))).status).toBe(200);
    expect((await api("GET", tbase(s), undefined, bearer(s.lead))).status).toBe(404);
    expect((await api<{ data: { crew: unknown[] } }>("GET", `/api/v1/ops/events/${s.id}/crew`, undefined, bearer(s.org))).body.data.crew).toHaveLength(1);
    // ยกเลิกรหัส → ใช้ผูกไม่ได้
    await api("DELETE", `/api/v1/ops/events/${s.id}/team-invite`, undefined, bearer(s.org));
    expect((await api("POST", `/api/v1/ops/teams/${s.team}/join`, { code }, bearer(s.lead))).status).toBe(404);
  });
});
