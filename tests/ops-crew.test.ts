import { strToU8, zipSync } from "fflate";
import { beforeEach, describe, expect, it } from "vitest";
import { api, baseUrl, resetDb } from "./helpers";
import { bearer, createRace, registerRunner } from "./fixtures";

type Team = { key: string; name: string; color: string };
type Crew = { id: number; name: string; rank: string | null; unit: string | null; phone: string | null; team: string; role: string; stationId: number | null; source: string };
type Report = { added: number; updated: number; skipped: number; unmatched: { name: string; point: string }[] };

async function setup() {
  const org = await registerRunner({ email: "org@example.com", handle: "organizer" });
  const t = org.body.data.token;
  const id = (await createRace(t)).body.data.event.id;
  await api("POST", `/api/v1/ops/events/${id}/enable`, undefined, bearer(t));
  const w1 = (await api<{ data: { station: { id: number } } }>("POST", `/api/v1/ops/events/${id}/stations`, { kind: "water", lng: 100.5, lat: 13.7 }, bearer(t))).body.data.station.id;
  const p626 = (await api<{ data: { station: { id: number } } }>("POST", `/api/v1/ops/events/${id}/stations`, { kind: "traffic", lng: 100.51, lat: 13.71, code: "626", name: "แยกสามย่าน" }, bearer(t))).body.data.station.id;
  return { id, t, w1, p626 };
}

async function importFile(s: { id: number; t: string }, name: string, bytes: Uint8Array, team = "volunteer") {
  const fd = new FormData();
  fd.append("file", new Blob([bytes as BlobPart]), name);
  fd.append("team", team);
  const res = await fetch(`${baseUrl()}/api/v1/ops/events/${s.id}/crew/import`, { method: "POST", body: fd, headers: { authorization: `Bearer ${s.t}` } });
  return { status: res.status, body: (await res.json()) as { data?: { report: Report }; error?: { code: string } } };
}
const crewOf = async (s: { id: number; t: string }) => (await api<{ data: { crew: Crew[]; teams: Team[] } }>("GET", `/api/v1/ops/events/${s.id}/crew`, undefined, bearer(s.t))).body.data;

// .xlsx เล็กที่สุด: sharedStrings + sheet1
function makeXlsx(rows: string[][]): Uint8Array {
  const strings: string[] = [];
  const si = (v: string) => {
    let i = strings.indexOf(v);
    if (i < 0) i = strings.push(v) - 1;
    return i;
  };
  const col = (i: number) => String.fromCharCode(65 + i);
  const sheet = `<?xml version="1.0"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${rows
    .map((r, ri) => `<row r="${ri + 1}">${r.map((v, ci) => `<c r="${col(ci)}${ri + 1}" t="s"><v>${si(v)}</v></c>`).join("")}</row>`)
    .join("")}</sheetData></worksheet>`;
  const sst = `<?xml version="1.0"?><sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">${strings.map((s) => `<si><t>${s.replace(/&/g, "&amp;").replace(/</g, "&lt;")}</t></si>`).join("")}</sst>`;
  const wb = `<?xml version="1.0"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="ตำรวจ" sheetId="1" r:id="rId1"/></sheets></workbook>`;
  const rels = `<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>`;
  return zipSync({ "xl/workbook.xml": strToU8(wb), "xl/_rels/workbook.xml.rels": strToU8(rels), "xl/worksheets/sheet1.xml": strToU8(sheet), "xl/sharedStrings.xml": strToU8(sst) });
}

describe("Ops Room — ทีมงานภาคสนาม", () => {
  beforeEach(resetDb);

  it("ฝ่าย: ตั้งต้น 4 ฝ่าย, เพิ่ม/เปลี่ยนชื่อได้, ลบอาสาไม่ได้, ลบฝ่ายที่ยังมีคนไม่ได้", async () => {
    const s = await setup();
    const t0 = (await api<{ data: { teams: Team[] } }>("GET", `/api/v1/ops/events/${s.id}/teams`, undefined, bearer(s.t))).body.data.teams;
    expect(t0.map((t) => t.key)).toEqual(["police", "course", "volunteer", "medical"]);

    const next = [...t0.map((t) => (t.key === "medical" ? { ...t, name: "กู้ชีพ" } : t)), { key: "rescue", name: "มูลนิธิ", color: "#0f766e" }];
    const put = await api<{ data: { teams: Team[] } }>("PUT", `/api/v1/ops/events/${s.id}/teams`, { teams: next }, bearer(s.t));
    expect(put.status).toBe(200);
    expect(put.body.data.teams.find((t) => t.key === "medical")?.name).toBe("กู้ชีพ");
    expect(put.body.data.teams.some((t) => t.key === "rescue")).toBe(true);

    expect((await api("PUT", `/api/v1/ops/events/${s.id}/teams`, { teams: next.filter((t) => t.key !== "volunteer") }, bearer(s.t))).status).toBe(400);
    await api("POST", `/api/v1/ops/events/${s.id}/crew`, { name: "สมชาย", team: "rescue" }, bearer(s.t));
    const inUse = await api<{ error: { code: string } }>("PUT", `/api/v1/ops/events/${s.id}/teams`, { teams: next.filter((t) => t.key !== "rescue") }, bearer(s.t));
    expect(inUse.status).toBe(409);
    expect(inUse.body.error.code).toBe("team_in_use");
  });

  it("เพิ่มคน + ลงจุด + แก้ + ลบ; จุดงานอื่น/ฝ่ายที่ไม่มี = 400; ลบจุดแล้วคนหลุดจากจุด; ผู้ควบคุมดูได้แก้ไม่ได้", async () => {
    const s = await setup();
    const add = await api<{ data: { crew: Crew } }>("POST", `/api/v1/ops/events/${s.id}/crew`, { name: "ร.ต.อ. สมชาย ใจดี", phone: "+66 81-234-5678", team: "police", stationId: s.p626 }, bearer(s.t));
    expect(add.status).toBe(201);
    expect(add.body.data.crew).toMatchObject({ phone: "0812345678", team: "police", stationId: s.p626, source: "manual" });
    const c = add.body.data.crew.id;

    expect((await api("POST", `/api/v1/ops/events/${s.id}/crew`, { name: "x", team: "nope" }, bearer(s.t))).status).toBe(400);
    const other = await setupOther();
    expect((await api("PATCH", `/api/v1/ops/events/${s.id}/crew/${c}`, { stationId: other }, bearer(s.t))).status).toBe(400);

    const moved = await api<{ data: { crew: Crew } }>("PATCH", `/api/v1/ops/events/${s.id}/crew/${c}`, { stationId: s.w1, role: "lead" }, bearer(s.t));
    expect(moved.body.data.crew).toMatchObject({ stationId: s.w1, role: "lead" });

    const ctl = (await registerRunner({ email: "c@example.com", handle: "ctl" })).body.data.token;
    await api("POST", `/api/v1/events/${s.id}/roles`, { handle: "ctl", role: "controller" }, bearer(s.t));
    expect((await api("GET", `/api/v1/ops/events/${s.id}/crew`, undefined, bearer(ctl))).status).toBe(200);
    expect((await api("POST", `/api/v1/ops/events/${s.id}/crew`, { name: "y", team: "police" }, bearer(ctl))).status).toBe(403);

    await api("DELETE", `/api/v1/ops/events/${s.id}/stations/${s.w1}`, undefined, bearer(s.t));
    expect((await crewOf(s)).crew.find((x) => x.id === c)?.stationId).toBeNull();
    expect((await api("DELETE", `/api/v1/ops/events/${s.id}/crew/${c}`, undefined, bearer(s.t))).status).toBe(200);
    expect((await crewOf(s)).crew).toHaveLength(0);
  });

  it("นำเข้า CSV หัวไทย: รวมชื่อ+นามสกุล, จับฝ่ายจากคำ, จับคู่จุดด้วยรหัส, รายงานจุดที่หาไม่เจอ; นำเข้าซ้ำ = อัปเดต", async () => {
    const s = await setup();
    const csv = ["ลำดับ,ชื่อ,นามสกุล,ยศ,สังกัด,เบอร์โทร,ฝ่าย,รหัสจุด", "1,สมชาย,ใจดี,ร.ต.อ.,สน.ปทุมวัน,081-111-1111,ตำรวจจราจร,626", "2,สมหญิง,รักวิ่ง,,,0822222222,อาสาสมัคร,W1", "3,มานะ,อดทน,,,,,Z9", ",,,,,,,"].join("\n");
    const r1 = await importFile(s, "police.csv", strToU8(csv));
    expect(r1.status).toBe(200);
    expect(r1.body.data!.report).toMatchObject({ added: 3, updated: 0 });
    expect(r1.body.data!.report.unmatched).toEqual([{ name: "มานะ อดทน", point: "Z9" }]);
    const crew = (await crewOf(s)).crew;
    const somchai = crew.find((c) => c.name === "สมชาย ใจดี")!;
    expect(somchai).toMatchObject({ rank: "ร.ต.อ.", unit: "สน.ปทุมวัน", phone: "0811111111", team: "police", stationId: s.p626, source: "import" });
    expect(crew.find((c) => c.name === "สมหญิง รักวิ่ง")).toMatchObject({ team: "volunteer", stationId: s.w1 });
    expect(crew.find((c) => c.name === "มานะ อดทน")).toMatchObject({ team: "volunteer", stationId: null });

    const r2 = await importFile(s, "police.csv", strToU8(csv));
    expect(r2.body.data!.report).toMatchObject({ added: 0, updated: 3 });
    expect((await crewOf(s)).crew).toHaveLength(3);
  });

  it("นำเข้า .xlsx (sharedStrings) ด้วยฝ่ายตั้งต้น; ส่งออก CSV มี BOM + หัวไทย + ชื่อจุด", async () => {
    const s = await setup();
    const xlsx = makeXlsx([
      ["ชื่อ-นามสกุล", "ตำแหน่ง", "โทรศัพท์", "จุดประจำการ"],
      ["ด.ต. ประยุทธ มั่นคง", "ผบ.หมู่", "0899999999", "แยกสามย่าน"],
      ["ส.ต.ท. วีระ กล้าหาญ", "", "", ""],
    ]);
    const r = await importFile(s, "ตำรวจ.xlsx", xlsx, "police");
    expect(r.status).toBe(200);
    expect(r.body.data!.report.added).toBe(2);
    const crew = (await crewOf(s)).crew;
    expect(crew.find((c) => c.name.includes("ประยุทธ"))).toMatchObject({ team: "police", rank: "ผบ.หมู่", stationId: s.p626 });

    const res = await fetch(`${baseUrl()}/api/v1/ops/events/${s.id}/crew/export`, { headers: { authorization: `Bearer ${s.t}` } });
    expect(res.headers.get("content-type")).toContain("text/csv");
    const bytes = new Uint8Array(await res.arrayBuffer());
    expect([...bytes.slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf]); // BOM ให้ Excel อ่านไทยถูก
    const text = new TextDecoder().decode(bytes);
    expect(text).toContain("ชื่อ,ยศ,หน่วย,เบอร์,ฝ่าย");
    expect(text).toContain("ด.ต. ประยุทธ มั่นคง");
    expect(text).toContain("แยกสามย่าน");

    const bad = await importFile(s, "x.xlsx", strToU8("not a zip"));
    expect(bad.status).toBe(400);
  });
});

async function setupOther() {
  const org = await registerRunner({ email: "o2@example.com", handle: "organizer2" });
  const t = org.body.data.token;
  const id = (await createRace(t, { title: "Other race" })).body.data.event.id;
  await api("POST", `/api/v1/ops/events/${id}/enable`, undefined, bearer(t));
  return (await api<{ data: { station: { id: number } } }>("POST", `/api/v1/ops/events/${id}/stations`, { kind: "water", lng: 100.5, lat: 13.7 }, bearer(t))).body.data.station.id;
}
