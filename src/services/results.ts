import { and, eq, isNotNull, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { ApiError } from "@/lib/api";
import type { EventRow } from "./events";

const { raceResults, registrations, runningRecords, runners } = schema;

export type ParsedRow = { line: number; bib: string; finishTimeSec: number; rank: number | null };
export type ParseError = { line: number; message: string };

// "1:02:03" | "62:03" | "3723" → วินาที
export function parseTime(v: string): number | null {
  const t = v.trim();
  if (!t) return null;
  if (/^\d+$/.test(t)) return Number(t);
  const parts = t.split(":").map((x) => x.trim());
  if (parts.length < 2 || parts.length > 3 || parts.some((p) => !/^\d+(\.\d+)?$/.test(p))) return null;
  const nums = parts.map(Number);
  const [h, m, s] = nums.length === 3 ? nums : [0, nums[0], nums[1]];
  if (m >= 60 || s >= 60) return null;
  return Math.round(h * 3600 + m * 60 + s);
}

// CSV เล็กๆ: รองรับ comma/semicolon/tab, header ต้องมี bib และ time (rank ไม่บังคับ)
export function parseResultsCsv(text: string): { rows: ParsedRow[]; errors: ParseError[] } {
  const lines = text.replace(/^﻿/, "").split(/\r?\n/).filter((l) => l.trim());
  if (lines.length < 2) throw new ApiError(400, "bad_request", "ไฟล์ว่างหรือไม่มีข้อมูล");
  const delim = [",", ";", "\t"].sort((a, b) => lines[0].split(b).length - lines[0].split(a).length)[0];
  const header = lines[0].split(delim).map((h) => h.trim().toLowerCase().replace(/^"|"$/g, ""));
  const idx = (names: string[]) => header.findIndex((h) => names.includes(h));
  const bibIdx = idx(["bib", "bib_number", "bibnumber", "เบอร์", "เลขบิบ"]);
  const timeIdx = idx(["time", "finish", "finish_time", "finishtime", "net", "nettime", "chip", "chiptime", "gun", "guntime", "เวลา"]);
  const rankIdx = idx(["rank", "place", "position", "อันดับ"]);
  if (bibIdx < 0 || timeIdx < 0) throw new ApiError(400, "bad_request", "CSV ต้องมีคอลัมน์ bib และ time (rank ไม่บังคับ)");
  const rows: ParsedRow[] = [];
  const errors: ParseError[] = [];
  lines.slice(1).forEach((line, i) => {
    const cols = line.split(delim).map((c) => c.trim().replace(/^"|"$/g, ""));
    const bib = (cols[bibIdx] ?? "").toUpperCase();
    const time = parseTime(cols[timeIdx] ?? "");
    const rank = rankIdx >= 0 && cols[rankIdx] ? Number(cols[rankIdx]) : null;
    if (!bib) return errors.push({ line: i + 2, message: "ไม่มี BIB" });
    if (time === null) return errors.push({ line: i + 2, message: `เวลาไม่ถูกต้อง: ${cols[timeIdx] ?? ""}` });
    rows.push({ line: i + 2, bib, finishTimeSec: time, rank: rank && Number.isFinite(rank) ? rank : null });
  });
  return { rows, errors };
}

// แทนที่ผลทั้งชุดของงาน แล้ว apply ลง running_records ของ registration ที่ confirmed (เช็กอินแล้วหรือไม่ก็ได้ — มีผล = มาวิ่ง)
export async function applyResults(event: EventRow, rows: ParsedRow[]) {
  const regs = await db
    .select({ id: registrations.id, bib: registrations.bibNumber, runnerId: registrations.runnerId, checkedInAt: registrations.checkedInAt })
    .from(registrations)
    .where(and(eq(registrations.eventId, event.id), eq(registrations.status, "confirmed"), isNotNull(registrations.bibNumber)));
  const byBib = new Map(regs.map((r) => [r.bib!.toUpperCase(), r]));
  const unmatchedBibs: string[] = [];
  let applied = 0;

  await db.transaction(async (tx) => {
    // ล้างผลเก่าออกจาก records ก่อน (เฉพาะ record ของงานนี้)
    await tx.update(runningRecords).set({ finishTimeSec: null, rank: null, updatedAt: new Date() }).where(eq(runningRecords.eventId, event.id));
    await tx.delete(raceResults).where(eq(raceResults.eventId, event.id));
    const seen = new Set<string>();
    for (const row of rows) {
      if (seen.has(row.bib)) continue;
      seen.add(row.bib);
      const reg = byBib.get(row.bib);
      await tx.insert(raceResults).values({ eventId: event.id, bibNumber: row.bib, finishTimeSec: row.finishTimeSec, rank: row.rank, registrationId: reg?.id ?? null });
      if (!reg) {
        unmatchedBibs.push(row.bib);
        continue;
      }
      // มีผล = มาวิ่งจริง → ถือว่าเช็กอิน และต้องมี Verified Record
      if (!reg.checkedInAt) await tx.update(registrations).set({ checkedInAt: new Date(), updatedAt: new Date() }).where(eq(registrations.id, reg.id));
      const existing = await tx.select({ id: runningRecords.id }).from(runningRecords).where(eq(runningRecords.registrationId, reg.id)).limit(1);
      if (existing[0]) {
        await tx.update(runningRecords).set({ finishTimeSec: row.finishTimeSec, rank: row.rank, updatedAt: new Date() }).where(eq(runningRecords.id, existing[0].id));
      } else {
        const dist = await tx.execute(sql`select distance_m from distances d join registrations r on r.distance_id = d.id where r.id = ${reg.id}`);
        const distanceM = (dist.rows[0] as { distance_m: number } | undefined)?.distance_m ?? event.distanceM ?? 0;
        await tx.insert(runningRecords).values({
          runnerId: reg.runnerId,
          source: "registration",
          eventId: event.id,
          registrationId: reg.id,
          eventTitle: event.title,
          eventType: event.type,
          date: new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Bangkok" }).format(event.startsAt),
          distanceM,
          finishTimeSec: row.finishTimeSec,
          rank: row.rank,
          verified: true,
        });
      }
      applied++;
    }
  });

  // คนที่เช็กอินแต่ไม่มีผลในไฟล์
  const resultBibs = new Set(rows.map((r) => r.bib));
  const missingIds = regs.filter((r) => r.checkedInAt && !resultBibs.has(r.bib!.toUpperCase()));
  const missingCheckedIn = missingIds.length
    ? (
        await db
          .select({ bibNumber: registrations.bibNumber, handle: runners.handle, nickname: runners.nickname })
          .from(registrations)
          .innerJoin(runners, eq(runners.id, registrations.runnerId))
          .where(sql`${registrations.id} in ${missingIds.map((r) => r.id)}`)
      ).map((r) => ({ bibNumber: r.bibNumber!, handle: r.handle, nickname: r.nickname }))
    : [];

  return { applied, unmatchedBibs, missingCheckedIn };
}

export async function resultsSummary(eventId: number) {
  const rows = await db
    .select({ uploaded: sql<number>`count(*)::int`, matched: sql<number>`count(registration_id)::int`, last: sql<string | null>`max(uploaded_at)` })
    .from(raceResults)
    .where(eq(raceResults.eventId, eventId));
  return { uploaded: rows[0]?.uploaded ?? 0, matched: rows[0]?.matched ?? 0, uploadedAt: rows[0]?.last ?? null };
}
