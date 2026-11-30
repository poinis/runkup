import { and, asc, eq, ilike } from "drizzle-orm";
import { db, schema } from "@/db";
import { ApiError } from "@/lib/api";
import { DEFAULT_TEAMS } from "@/lib/ops-stations";
import { parseCsv } from "@/lib/strava-export";
import { readXlsx } from "@/lib/xlsx-read";

const { opsTeams, opsCrew, opsStations } = schema;

// ---------- ฝ่าย ----------
export type TeamDto = { key: string; name: string; color: string };

export async function listTeams(eventId: number): Promise<TeamDto[]> {
  let rows = await db.select().from(opsTeams).where(eq(opsTeams.eventId, eventId)).orderBy(asc(opsTeams.sort), asc(opsTeams.id));
  if (!rows.length) {
    await db
      .insert(opsTeams)
      .values(DEFAULT_TEAMS.map((t, i) => ({ eventId, key: t.key, name: t.name, color: t.color, sort: i })))
      .onConflictDoNothing();
    rows = await db.select().from(opsTeams).where(eq(opsTeams.eventId, eventId)).orderBy(asc(opsTeams.sort), asc(opsTeams.id));
  }
  return rows.map((r) => ({ key: r.key, name: r.name, color: r.color }));
}

// แทนที่รายการฝ่ายทั้งชุด: ห้ามลบ volunteer และห้ามลบฝ่ายที่ยังมีคน/จุด
export async function saveTeams(eventId: number, teams: TeamDto[]): Promise<TeamDto[]> {
  const keys = teams.map((t) => t.key);
  if (new Set(keys).size !== keys.length) throw new ApiError(400, "bad_request", "รหัสฝ่ายซ้ำกัน");
  if (!keys.includes("volunteer")) throw new ApiError(400, "bad_request", "ฝ่ายอาสาสมัครลบไม่ได้ (ใช้กับระบบรับสมัครอาสา)");
  const cur = await listTeams(eventId);
  const removed = cur.filter((c) => !keys.includes(c.key)).map((c) => c.key);
  for (const k of removed) {
    const [c] = await db.select({ id: opsCrew.id }).from(opsCrew).where(and(eq(opsCrew.eventId, eventId), eq(opsCrew.team, k))).limit(1);
    const [s] = await db.select({ id: opsStations.id }).from(opsStations).where(and(eq(opsStations.eventId, eventId), eq(opsStations.team, k))).limit(1);
    if (c || s) throw new ApiError(409, "team_in_use", `ฝ่าย ${cur.find((x) => x.key === k)?.name ?? k} ยังมีคนหรือจุดอยู่ ย้ายออกก่อนจึงลบได้`);
  }
  await db.transaction(async (tx) => {
    await tx.delete(opsTeams).where(eq(opsTeams.eventId, eventId));
    await tx.insert(opsTeams).values(teams.map((t, i) => ({ eventId, key: t.key, name: t.name.trim(), color: t.color, sort: i })));
  });
  return listTeams(eventId);
}

// ---------- รายชื่อ ----------
export type CrewRow = typeof opsCrew.$inferSelect;
export const toCrewDto = (c: CrewRow) => ({
  id: c.id,
  name: c.name,
  rank: c.rank,
  unit: c.unit,
  phone: c.phone,
  team: c.team,
  role: c.role,
  note: c.note,
  stationId: c.stationId,
  status: c.status,
  source: c.source,
  runnerId: c.runnerId,
});
export type CrewDto = ReturnType<typeof toCrewDto>;

export const normPhone = (s: string | null | undefined): string | null => {
  const d = String(s ?? "").replace(/\D/g, "");
  if (!d) return null;
  return d.startsWith("66") && d.length === 11 ? `0${d.slice(2)}` : d;
};

export async function listCrew(eventId: number): Promise<CrewRow[]> {
  return db.select().from(opsCrew).where(eq(opsCrew.eventId, eventId)).orderBy(asc(opsCrew.team), asc(opsCrew.name), asc(opsCrew.id));
}

async function getCrew(eventId: number, id: number): Promise<CrewRow> {
  const [c] = await db.select().from(opsCrew).where(and(eq(opsCrew.eventId, eventId), eq(opsCrew.id, id))).limit(1);
  if (!c) throw new ApiError(404, "not_found", "ไม่พบรายชื่อนี้");
  return c;
}

async function checkStation(eventId: number, stationId: number | null | undefined) {
  if (stationId == null) return;
  const [s] = await db.select({ id: opsStations.id }).from(opsStations).where(and(eq(opsStations.eventId, eventId), eq(opsStations.id, stationId))).limit(1);
  if (!s) throw new ApiError(400, "bad_request", "จุดนี้ไม่ใช่ของงานนี้");
}
async function checkTeam(eventId: number, team: string | undefined) {
  if (team === undefined) return;
  if (!(await listTeams(eventId)).some((t) => t.key === team)) throw new ApiError(400, "bad_request", "ไม่พบฝ่ายนี้ในงาน");
}

export type CrewInput = { name: string; rank?: string | null; unit?: string | null; phone?: string | null; team: string; role?: "staff" | "lead"; note?: string | null; stationId?: number | null };

export async function addCrew(eventId: number, input: CrewInput): Promise<CrewRow> {
  await checkTeam(eventId, input.team);
  await checkStation(eventId, input.stationId);
  const [row] = await db
    .insert(opsCrew)
    .values({ eventId, name: input.name.trim(), rank: input.rank ?? null, unit: input.unit ?? null, phone: normPhone(input.phone), team: input.team, role: input.role ?? "staff", note: input.note ?? null, stationId: input.stationId ?? null, source: "manual" })
    .returning();
  return row;
}

export async function updateCrew(eventId: number, id: number, patch: Partial<CrewInput>): Promise<CrewRow> {
  const cur = await getCrew(eventId, id);
  await checkTeam(eventId, patch.team);
  await checkStation(eventId, patch.stationId);
  const [row] = await db
    .update(opsCrew)
    .set({
      name: patch.name?.trim() || cur.name,
      rank: patch.rank === undefined ? cur.rank : patch.rank,
      unit: patch.unit === undefined ? cur.unit : patch.unit,
      phone: patch.phone === undefined ? cur.phone : normPhone(patch.phone),
      team: patch.team ?? cur.team,
      role: patch.role ?? cur.role,
      note: patch.note === undefined ? cur.note : patch.note,
      stationId: patch.stationId === undefined ? cur.stationId : patch.stationId,
      updatedAt: new Date(),
    })
    .where(eq(opsCrew.id, id))
    .returning();
  return row;
}

export async function deleteCrew(eventId: number, id: number): Promise<void> {
  await getCrew(eventId, id);
  await db.delete(opsCrew).where(eq(opsCrew.id, id));
}

// ---------- นำเข้า Excel / CSV ----------
const COLMAP: Record<string, string[]> = {
  name: ["ชื่อ-นามสกุล", "ชื่อ-สกุล", "ชื่อ นามสกุล", "ชื่อสกุล", "ชื่อ", "name", "fullname", "full name"],
  first_name: ["ชื่อจริง", "first name", "firstname"],
  last_name: ["นามสกุล", "สกุล", "last name", "lastname", "surname"],
  rank: ["ยศ", "ตำแหน่ง", "rank", "position", "title"],
  unit: ["หน่วย", "สังกัด", "หน่วยงาน", "สน.", "unit", "department"],
  phone: ["เบอร์โทร", "เบอร์", "โทร", "โทรศัพท์", "มือถือ", "phone", "tel", "mobile"],
  team: ["ทีม", "ฝ่าย", "ประเภท", "กลุ่ม", "team", "group", "type"],
  point_code: ["รหัสจุด", "รหัส", "code", "point code"],
  point_name: ["จุดประจำการ", "จุดยืน", "จุด", "ตำแหน่งจุด", "point", "location", "station"],
  role: ["บทบาท", "หน้าที่", "role"],
  note: ["หมายเหตุ", "note", "remark", "remarks"],
};
const TEAM_WORDS: Record<string, string[]> = {
  police: ["police", "ตำรวจ", "จราจร", "สายตรวจ", "ตร"],
  course: ["course", "เส้นทาง", "route", "ทีมเส้นทาง", "มาร์แชล"],
  volunteer: ["volunteer", "อาสา", "อาสาสมัคร", "vol"],
  medical: ["medical", "แพทย์", "พยาบาล", "medic", "ems", "กู้ชีพ"],
};

export function detectCols(header: string[]): Record<string, number> {
  const norm = (s: string) => String(s ?? "").trim().toLowerCase().replace(/[\s_\-.()]/g, "");
  const cols = header.map(norm);
  const idx: Record<string, number> = {};
  const used = new Set<number>();
  for (const key of Object.keys(COLMAP))
    for (const alias of COLMAP[key]) {
      const i = cols.indexOf(norm(alias));
      if (i >= 0 && !used.has(i)) {
        idx[key] = i;
        used.add(i);
        break;
      }
    }
  for (const key of Object.keys(COLMAP)) {
    if (idx[key] != null) continue;
    for (const alias of COLMAP[key].map(norm).sort((a, b) => b.length - a.length)) {
      if (alias.length < 3) continue;
      const i = cols.findIndex((c, j) => !used.has(j) && c && (c.includes(alias) || alias.includes(c)));
      if (i >= 0) {
        idx[key] = i;
        used.add(i);
        break;
      }
    }
  }
  return idx;
}

function teamOf(v: string, fallback: string, teams: TeamDto[]): string {
  const s = v.trim().toLowerCase();
  if (!s) return fallback;
  for (const t of teams) if (s === t.key || s.includes(t.name.toLowerCase())) return t.key;
  for (const [t, words] of Object.entries(TEAM_WORDS)) if (words.some((w) => s.includes(w)) && teams.some((x) => x.key === t)) return t;
  return fallback;
}

export type ImportReport = { added: number; updated: number; skipped: number; unmatched: { name: string; point: string }[]; sheets: { name: string; rows?: number; error?: string }[] };

export async function importCrew(eventId: number, file: { name: string; bytes: Uint8Array }, defaultTeam: string): Promise<ImportReport> {
  const teams = await listTeams(eventId);
  if (!teams.some((t) => t.key === defaultTeam)) throw new ApiError(400, "bad_request", "ไม่พบฝ่ายตั้งต้นนี้");
  const isXlsx = /\.xlsx$/i.test(file.name) || (file.bytes[0] === 0x50 && file.bytes[1] === 0x4b);
  let sheets: { name: string; rows: string[][] }[];
  try {
    sheets = isXlsx ? readXlsx(file.bytes) : [{ name: file.name, rows: parseCsv(new TextDecoder().decode(file.bytes).replace(/\t/g, ",")) }];
  } catch (e) {
    throw new ApiError(400, "bad_request", e instanceof Error ? e.message : "อ่านไฟล์ไม่ได้");
  }
  const stations = await db.select().from(opsStations).where(eq(opsStations.eventId, eventId));
  const existing = await listCrew(eventId);
  const report: ImportReport = { added: 0, updated: 0, skipped: 0, unmatched: [], sheets: [] };
  for (const sheet of sheets) {
    const rows = sheet.rows.filter((r) => r.some((x) => String(x ?? "").trim()));
    if (rows.length < 2) continue;
    const hi = rows.findIndex((r) => {
      const i = detectCols(r);
      return i.name != null || (i.first_name != null && i.last_name != null);
    });
    if (hi < 0) {
      report.sheets.push({ name: sheet.name, error: "ไม่พบคอลัมน์ชื่อ" });
      continue;
    }
    const idx = detectCols(rows[hi]);
    const get = (r: string[], k: string) => (idx[k] == null ? "" : String(r[idx[k]] ?? "").trim());
    let n = 0;
    for (const r of rows.slice(hi + 1)) {
      let name = get(r, "name") || get(r, "first_name");
      const last = get(r, "last_name");
      if (last && name && !name.includes(last)) name = `${name} ${last}`;
      if (!name) {
        report.skipped++;
        continue;
      }
      const phone = normPhone(get(r, "phone"));
      const team = teamOf(get(r, "team"), defaultTeam, teams);
      const role = /หัวหน้า|lead|head/i.test(get(r, "role")) ? "lead" : "staff";
      const code = get(r, "point_code");
      const pname = get(r, "point_name");
      let station = code ? stations.find((s) => s.code?.toLowerCase() === code.toLowerCase()) : undefined;
      if (!station && pname) station = stations.find((s) => s.name.includes(pname) || pname.includes(s.name));
      if (!station && (code || pname)) report.unmatched.push({ name, point: code || pname });
      const values = { name: name.slice(0, 120), rank: get(r, "rank") || null, unit: get(r, "unit") || null, phone, team, role, note: get(r, "note") || null };
      const same = existing.find((c) => c.name === values.name && (c.phone ?? null) === phone) ?? (!phone ? existing.find((c) => c.name === values.name) : undefined);
      if (same) {
        const [row] = await db
          .update(opsCrew)
          .set({ ...values, rank: values.rank ?? same.rank, unit: values.unit ?? same.unit, note: values.note ?? same.note, stationId: station?.id ?? same.stationId, updatedAt: new Date() })
          .where(eq(opsCrew.id, same.id))
          .returning();
        Object.assign(same, row);
        report.updated++;
      } else {
        const [row] = await db.insert(opsCrew).values({ eventId, ...values, stationId: station?.id ?? null, source: "import" }).returning();
        existing.push(row);
        report.added++;
      }
      n++;
    }
    report.sheets.push({ name: sheet.name, rows: n });
  }
  return report;
}

// ---------- ส่งออก CSV ----------
const csvCell = (v: unknown) => {
  const s = String(v ?? "");
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
export async function crewCsv(eventId: number): Promise<string> {
  const [crew, teams, stations] = await Promise.all([listCrew(eventId), listTeams(eventId), db.select().from(opsStations).where(eq(opsStations.eventId, eventId))]);
  const head = ["ชื่อ", "ยศ", "หน่วย", "เบอร์", "ฝ่าย", "หน้าที่", "รหัสจุด", "จุด", "กม.", "สถานะ", "หมายเหตุ"];
  const lines = crew.map((c) => {
    const s = stations.find((x) => x.id === c.stationId);
    return [c.name, c.rank, c.unit, c.phone, teams.find((t) => t.key === c.team)?.name ?? c.team, c.role === "lead" ? "หัวหน้าจุด" : "", s?.code, s?.name, s?.kmMark, c.status, c.note].map(csvCell).join(",");
  });
  return `﻿${[head.join(","), ...lines].join("\r\n")}\r\n`;
}

export async function searchCrew(eventId: number, q: string) {
  return db.select().from(opsCrew).where(and(eq(opsCrew.eventId, eventId), ilike(opsCrew.name, `%${q}%`))).limit(50);
}
