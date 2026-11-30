import { and, desc, eq, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { ApiError } from "@/lib/api";
import { segKm } from "@/lib/ops-geo";
import { DEFAULT_RADIUS_M } from "@/lib/ops-stations";
import { readSigned, signValue } from "@/lib/signed-cookie";
import { saveImage } from "@/lib/uploads";
import type { EventRow } from "./events";

const { events, opsStations, opsCrew, opsCheckins, opsIncidents } = schema;

// ---------- ช่วงเวลาเช็กอิน (เวลาไทย) ----------
const BKK = 7 * 3_600_000;
const pad = (n: number) => String(n).padStart(2, "0");
const toHm = (min: number) => `${pad(Math.floor(Math.max(0, Math.min(1439, min)) / 60))}:${pad(Math.max(0, Math.min(1439, min)) % 60)}`;
const hmToMin = (hm: string) => Number(hm.slice(0, 2)) * 60 + Number(hm.slice(3, 5));

export function checkinWindow(e: EventRow, now = new Date()) {
  const local = new Date(e.startsAt.getTime() + BKK);
  const date = local.toISOString().slice(0, 10);
  const start = local.getUTCHours() * 60 + local.getUTCMinutes();
  const open = e.opsCheckinOpen ?? toHm(start - 180);
  const close = e.opsCheckinClose ?? toHm(start + 360);
  const at = (hm: string) => Date.parse(`${date}T${hm}:00Z`) - BKK;
  const anytime = e.status === "draft" || process.env.OPS_CHECKIN_ANYTIME === "1";
  const isOpen = anytime || (now.getTime() >= at(open) && now.getTime() <= at(close));
  return { date, open, close, anytime, isOpen, endsAt: (hm: string | null) => (hm ? at(hm) : at(close)) };
}

// ---------- token ของจุด (ได้จากการใส่รหัสจุด) ----------
type StationToken = { k: "ops-st"; e: number; s: number };
export const stationToken = (eventId: number, stationId: number) => signValue({ k: "ops-st", e: eventId, s: stationId } satisfies StationToken, 16 * 3600);

async function fromToken(token: string | null | undefined) {
  const t = readSigned<StationToken>(token ?? undefined);
  if (!t || t.k !== "ops-st") throw new ApiError(401, "token_expired", "หมดเวลา ใส่รหัสจุดใหม่อีกครั้ง");
  const [e] = await db.select().from(events).where(eq(events.id, t.e)).limit(1);
  const [s] = await db.select().from(opsStations).where(and(eq(opsStations.id, t.s), eq(opsStations.eventId, t.e))).limit(1);
  if (!e || !s || !e.opsEnabledAt) throw new ApiError(404, "not_found", "จุดนี้ถูกลบหรือปิดแล้ว");
  return { event: e, station: s };
}

// รายชื่อที่จุด + สถานะเช็กอินล่าสุด (สำหรับหน้ามือถือ — ไม่ส่งเบอร์)
async function stationRoster(eventId: number, stationId: number) {
  const crew = await db.select().from(opsCrew).where(and(eq(opsCrew.eventId, eventId), eq(opsCrew.stationId, stationId))).orderBy(opsCrew.name);
  const last = crew.length
    ? await db
        .select()
        .from(opsCheckins)
        .where(and(eq(opsCheckins.eventId, eventId), sql`${opsCheckins.crewId} in (${sql.join(crew.map((c) => sql`${c.id}`), sql`, `)})`))
        .orderBy(desc(opsCheckins.at))
    : [];
  return crew.map((c) => {
    const ck = last.find((x) => x.crewId === c.id);
    return { id: c.id, name: c.name, rank: c.rank, role: c.role, status: c.status, bound: Boolean(c.deviceId), checkedInAt: ck?.at ?? null, result: ck?.result ?? null, checkedOutAt: ck?.checkoutAt ?? null };
  });
}

function stationPublic(s: typeof opsStations.$inferSelect) {
  return { id: s.id, code: s.code, name: s.name, kind: s.kind, lat: s.lat, lng: s.lng, radiusM: s.radiusM ?? DEFAULT_RADIUS_M, shiftStart: s.shiftStart, shiftEnd: s.shiftEnd, note: s.note };
}

export async function loginByCode(eventId: number, code: string) {
  const [e] = await db.select().from(events).where(eq(events.id, eventId)).limit(1);
  if (!e || !e.opsEnabledAt) throw new ApiError(404, "not_found", "ไม่พบงานนี้");
  const [s] = await db
    .select()
    .from(opsStations)
    .where(and(eq(opsStations.eventId, eventId), sql`lower(${opsStations.code}) = ${code.trim().toLowerCase()}`))
    .limit(1);
  if (!s) throw new ApiError(404, "bad_code", "ไม่พบรหัสจุดนี้ ตรวจสอบกับหัวหน้าทีม");
  const w = checkinWindow(e);
  return {
    token: stationToken(eventId, s.id),
    event: { id: e.id, title: e.title, startsAt: e.startsAt },
    station: stationPublic(s),
    window: { date: w.date, open: w.open, close: w.close, isOpen: w.isOpen, anytime: w.anytime },
    crew: await stationRoster(eventId, s.id),
  };
}

export async function stationStatus(token: string) {
  const { event, station } = await fromToken(token);
  const w = checkinWindow(event);
  return { station: stationPublic(station), window: { date: w.date, open: w.open, close: w.close, isOpen: w.isOpen, anytime: w.anytime }, crew: await stationRoster(event.id, station.id) };
}

async function crewAt(eventId: number, stationId: number, crewId: number) {
  const [c] = await db.select().from(opsCrew).where(and(eq(opsCrew.id, crewId), eq(opsCrew.eventId, eventId))).limit(1);
  if (!c || c.stationId !== stationId) throw new ApiError(400, "not_here", "เลือกชื่อของคุณที่จุดนี้ก่อน");
  return c;
}

const distM = (lng: number, lat: number, s: { lng: number; lat: number }) => Math.round(segKm([lng, lat], [s.lng, s.lat]) * 1000);

export async function checkIn(input: { token: string; crewId: number; lat: number; lng: number; accuracyM?: number | null; device?: string | null; photo?: File | null }) {
  const { event, station } = await fromToken(input.token);
  const c = await crewAt(event.id, station.id, input.crewId);
  const w = checkinWindow(event);
  if (!w.isOpen) throw new ApiError(403, "closed", `เช็กอินได้วันที่ ${w.date} เวลา ${w.open}–${w.close} น.`);
  if (!input.photo && process.env.OPS_CHECKIN_ANYTIME !== "1") throw new ApiError(400, "photo_required", "ต้องถ่ายรูปตอนเช็กอิน");
  if (!Number.isFinite(input.lat) || !Number.isFinite(input.lng)) throw new ApiError(400, "no_gps", "ไม่ได้รับพิกัด GPS เปิดตำแหน่งในมือถือแล้วลองใหม่");
  const device = input.device?.slice(0, 64) || null;
  if (device && c.deviceId && c.deviceId !== device) throw new ApiError(409, "other_device", "ชื่อนี้ผูกกับมือถือเครื่องอื่นแล้ว ติดต่อหัวหน้าทีมเพื่อปลดเครื่อง");
  const photoPath = input.photo ? await saveImage(input.photo, `ops/${event.id}`) : null;
  const radius = station.radiusM ?? DEFAULT_RADIUS_M;
  const d = distM(input.lng, input.lat, station);
  const result = d <= radius ? "ok" : "outside";
  const [row] = await db
    .insert(opsCheckins)
    .values({ eventId: event.id, crewId: c.id, stationId: station.id, lat: input.lat, lng: input.lng, accuracyM: input.accuracyM ? Math.round(input.accuracyM) : null, distanceM: d, result, photoPath, deviceId: device })
    .returning();
  await db.update(opsCrew).set({ status: "checked_in", deviceId: c.deviceId ?? device, updatedAt: new Date() }).where(eq(opsCrew.id, c.id));
  return { id: row.id, result, distanceM: d, radiusM: radius, at: row.at };
}

export async function checkOut(input: { token: string; crewId: number; lat?: number | null; lng?: number | null; note?: string | null }) {
  const { event, station } = await fromToken(input.token);
  const c = await crewAt(event.id, station.id, input.crewId);
  const [ck] = await db.select().from(opsCheckins).where(eq(opsCheckins.crewId, c.id)).orderBy(desc(opsCheckins.at)).limit(1);
  if (!ck) throw new ApiError(400, "not_checked_in", "ยังไม่ได้เช็กอิน");
  if (ck.checkoutAt) throw new ApiError(409, "already_out", "เช็กเอาต์ไปแล้ว");
  const w = checkinWindow(event);
  const early = !w.anytime && Date.now() < w.endsAt(station.shiftEnd) - 10 * 60_000;
  const note = input.note?.trim().slice(0, 300) || null;
  if (early && !note) throw new ApiError(409, "need_reason", `ยังไม่ถึงเวลาเลิก (${station.shiftEnd ?? w.close} น.) ใส่เหตุผลที่ออกก่อน`);
  const hasGps = Number.isFinite(input.lat) && Number.isFinite(input.lng);
  const d = hasGps ? distM(input.lng!, input.lat!, station) : null;
  const res = d == null ? "nogps" : d <= (station.radiusM ?? DEFAULT_RADIUS_M) ? "ok" : "outside";
  await db
    .update(opsCheckins)
    .set({ checkoutAt: new Date(), checkoutLat: hasGps ? input.lat! : null, checkoutLng: hasGps ? input.lng! : null, checkoutDistanceM: d, checkoutResult: res, checkoutNote: note })
    .where(eq(opsCheckins.id, ck.id));
  await db.update(opsCrew).set({ status: "done", updatedAt: new Date() }).where(eq(opsCrew.id, c.id));
  return { result: res, distanceM: d };
}

// ---------- แจ้งเหตุ ----------
export const INCIDENT_KINDS: Record<string, string> = {
  injury: "นักวิ่งบาดเจ็บ",
  medical: "หมดสติ / เจ็บป่วย",
  traffic: "จราจร / รถเข้าเส้นทาง",
  supply: "ของหมด / ต้องการของ",
  lost: "หลงทาง / ของหาย",
  other: "อื่นๆ",
};

async function telegram(text: string) {
  const token = process.env.OPS_TELEGRAM_BOT_TOKEN;
  const chat = process.env.OPS_TELEGRAM_CHAT_ID;
  if (!token || !chat) return;
  try {
    await fetch(`https://api.telegram.org/bot${token}/sendMessage`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ chat_id: chat, text }), signal: AbortSignal.timeout(8000) });
  } catch {
    /* ไม่ให้การแจ้ง Telegram ล้มทำให้แจ้งเหตุไม่สำเร็จ */
  }
}

export async function reportIncident(input: { token: string; kind: string; note?: string | null; lat?: number | null; lng?: number | null; crewId?: number | null; photo?: File | null }) {
  const { event, station } = await fromToken(input.token);
  if (!INCIDENT_KINDS[input.kind]) throw new ApiError(400, "bad_request", "เลือกประเภทเหตุ");
  let crewId: number | null = null;
  let who = "";
  if (input.crewId) {
    const c = await crewAt(event.id, station.id, input.crewId);
    crewId = c.id;
    who = c.name;
  }
  const photoPath = input.photo ? await saveImage(input.photo, `ops/${event.id}`) : null;
  const hasGps = Number.isFinite(input.lat) && Number.isFinite(input.lng);
  const [row] = await db
    .insert(opsIncidents)
    .values({ eventId: event.id, stationId: station.id, crewId, kind: input.kind, note: input.note?.trim().slice(0, 500) || null, lat: hasGps ? input.lat! : null, lng: hasGps ? input.lng! : null, photoPath })
    .returning();
  const lat = hasGps ? input.lat : station.lat;
  const lng = hasGps ? input.lng : station.lng;
  void telegram(
    `🚨 ${INCIDENT_KINDS[input.kind]} — ${event.title}\n📍 ${station.code ? `${station.code} · ` : ""}${station.name}${row.note ? `\n📝 ${row.note}` : ""}${who ? `\n👤 ${who}` : ""}\n🗺 https://www.google.com/maps?q=${lat},${lng}\n🖥 ${process.env.APP_URL ?? "https://runkup.com"}/ops/${event.id}/control`,
  );
  return { id: row.id };
}
