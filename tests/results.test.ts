import { beforeEach, describe, expect, it } from "vitest";
import { api, baseUrl, resetDb } from "./helpers";
import { bearer, createRace, organizerDetails, registerRunner, setDistances } from "./fixtures";

type Reg = { id: number; bibNumber: string | null };
type Upload = { data?: { applied: number; unmatchedBibs: string[]; missingCheckedIn: { bibNumber: string; handle: string }[]; errors: { line: number; message: string }[] }; error?: { code: string; message: string } };

async function raceWithCheckedIn() {
  const org = await registerRunner({ email: "org@example.com", handle: "organizer" });
  const t = org.body.data.token;
  const created = await createRace(t);
  const id = created.body.data.event.id;
  await setDistances(t, id, [{ label: "10K", distanceM: 10000, price: 0, quota: 100, bibPrefix: "B", bibStart: 1 }]);
  await api("PATCH", `/api/v1/events/${id}`, { organizerDetails }, bearer(t));
  await api("POST", `/api/v1/events/${id}/publish`, undefined, bearer(t));
  const ds = await api<{ data: { distances: { id: number }[] } }>("GET", `/api/v1/events/${id}/distances`);
  const d = ds.body.data.distances[0].id;
  const a = await registerRunner();
  const b = await registerRunner({ email: "b@example.com", handle: "bee" });
  const c = await registerRunner({ email: "c@example.com", handle: "cee" });
  const regs: Reg[] = [];
  for (const u of [a, b, c]) {
    const r = await api<{ data: { registration: Reg } }>("POST", `/api/v1/events/${id}/registrations`, { distanceId: d }, bearer(u.body.data.token));
    regs.push(r.body.data.registration);
  }
  // เช็กอิน a และ b (c ไม่มา)
  await api("POST", `/api/v1/registrations/${regs[0].id}/checkin`, {}, bearer(t));
  await api("POST", `/api/v1/registrations/${regs[1].id}/checkin`, {}, bearer(t));
  return { id, orgToken: t, tokens: { a: a.body.data.token, b: b.body.data.token }, regs };
}

async function uploadCsv(token: string, eventId: number, csv: string) {
  const fd = new FormData();
  fd.append("file", new Blob([csv], { type: "text/csv" }), "results.csv");
  const res = await fetch(`${baseUrl()}/api/v1/events/${eventId}/results`, { method: "POST", headers: { authorization: `Bearer ${token}` }, body: fd });
  return { status: res.status, body: (await res.json()) as Upload };
}

describe("ผลการแข่งขัน CSV", () => {
  beforeEach(resetDb);

  it("อัปโหลด CSV เติมเวลา/อันดับให้ Verified Record ถูกคน รายงาน BIB ไม่ตรง และคนเช็กอินที่ไม่มีผล", async () => {
    const r = await raceWithCheckedIn();
    const csv = "bib,time,rank\nB0001,00:52:10,1\nB0002,1:05:00,2\nB9999,0:40:00,3\n";
    const up = await uploadCsv(r.orgToken, r.id, csv);
    expect(up.status).toBe(200);
    expect(up.body.data!.applied).toBe(2);
    expect(up.body.data!.unmatchedBibs).toEqual(["B9999"]);
    expect(up.body.data!.missingCheckedIn).toEqual([]);

    const prof = await api<{ data: { records: { finishTimeSec: number | null; rank: number | null }[]; stats: { pbs: Record<string, number> } } }>("GET", "/api/v1/runners/oat");
    expect(prof.body.data.records[0].finishTimeSec).toBe(52 * 60 + 10);
    expect(prof.body.data.records[0].rank).toBe(1);
    expect(prof.body.data.stats.pbs["10K"]).toBe(3130);
  });

  it("เช็กอินแต่ไม่มีผล → รายงานชื่อ; อัปโหลดซ้ำแทนที่ผลเดิม", async () => {
    const r = await raceWithCheckedIn();
    const first = await uploadCsv(r.orgToken, r.id, "bib,time\nB0001,55:00\n");
    expect(first.body.data!.missingCheckedIn.map((x) => x.handle)).toEqual(["bee"]);
    const second = await uploadCsv(r.orgToken, r.id, "bib,time\nB0001,50:00\nB0002,58:30\n");
    expect(second.body.data!.applied).toBe(2);
    const prof = await api<{ data: { records: { finishTimeSec: number | null }[] } }>("GET", "/api/v1/runners/oat");
    expect(prof.body.data.records[0].finishTimeSec).toBe(3000);
    const sum = await api<{ data: { results: { uploaded: number; matched: number } } }>("GET", `/api/v1/events/${r.id}/summary`, undefined, bearer(r.orgToken));
    expect(sum.body.data.results.uploaded).toBe(2);
    expect(sum.body.data.results.matched).toBe(2);
  });

  it("รูปแบบผิด: ไม่มีคอลัมน์ bib → 400; เวลาผิดบางแถว → รายงาน errors และไม่ apply แถวนั้น", async () => {
    const r = await raceWithCheckedIn();
    const bad = await uploadCsv(r.orgToken, r.id, "number,time\nB0001,1:00:00\n");
    expect(bad.status).toBe(400);
    const partial = await uploadCsv(r.orgToken, r.id, "bib,time\nB0001,abc\nB0002,1:01:01\n");
    expect(partial.status).toBe(200);
    expect(partial.body.data!.applied).toBe(1);
    expect(partial.body.data!.errors[0].line).toBe(2);
  });

  it("คนที่ไม่ใช่ทีมงานอัปโหลดไม่ได้ (403)", async () => {
    const r = await raceWithCheckedIn();
    const res = await uploadCsv(r.tokens.a, r.id, "bib,time\nB0001,1:00:00\n");
    expect(res.status).toBe(403);
  });
});
