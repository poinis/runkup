import { randomBytes } from "node:crypto";
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { DISTANCE_COLORS, type LngLat } from "@/lib/ops-geo";
import type { EventRow } from "./events";
import { checkinWindow } from "./ops-checkin";
import { listCrew, listTeams } from "./ops-crew";
import { opsDistances } from "./ops";
import { listStations } from "./ops-stations";
import { listLandmarks } from "./ops-landmarks";
import { guideOf } from "./ops-roads";
import { listDistanceRoutes } from "./routes";

const { events } = schema;

// จุดที่แสดงในหน้าสาธารณะ = จุดบริการนักวิ่งเท่านั้น
export const PUBLIC_KINDS = ["water", "medical", "food", "baggage", "finish"];

// ข้อมูลหน้านำเสนอ · isPublic = ตัดชื่อ/เบอร์/จำนวนคน และจุดที่ไม่ใช่บริการนักวิ่ง
export async function presentPayload(e: EventRow, isPublic: boolean, teams: string[] | null = null) {
  const [ds, rs, stations, allTeams, crew, landmarks] = await Promise.all([opsDistances(e.id), listDistanceRoutes(e.id), listStations(e.id), listTeams(e.id), isPublic ? Promise.resolve([]) : listCrew(e.id), listLandmarks(e.id)]);
  const w = checkinWindow(e);
  const local = new Date(e.startsAt.getTime() + 7 * 3_600_000);
  return {
    public: isPublic,
    event: { id: e.id, title: e.title, date: w.date, startTime: local.toISOString().slice(11, 16), locationName: e.locationName, province: e.province, schedule: isPublic ? null : e.opsSchedule },
    landmarks,
    teams: teams ? allTeams.filter((t) => teams.includes(t.key)) : allTeams,
    distances: ds
      .map((d, i) => {
        const r = rs.find((x) => x.distanceId === d.id);
        return { id: d.id, label: d.label, distanceM: d.distanceM, color: DISTANCE_COLORS[i % DISTANCE_COLORS.length], coords: ((r?.coordinates ?? []) as LngLat[]), guide: r ? guideOf(r) : null };
      })
      .filter((d) => d.coords.length > 1),
    stations: stations
      .filter((s) => (!isPublic || PUBLIC_KINDS.includes(s.kind)) && (!teams || teams.includes(s.team)))
      .sort((a, b) => (a.kmMark ?? 999) - (b.kmMark ?? 999) || a.id - b.id)
      .map((s) => ({
        id: s.id,
        kind: s.kind,
        team: s.team,
        code: s.code,
        name: s.name,
        lng: s.lng,
        lat: s.lat,
        kmMark: s.kmMark,
        shiftStart: isPublic ? null : s.shiftStart,
        shiftEnd: isPublic ? null : s.shiftEnd,
        note: isPublic ? null : s.note,
        needCount: isPublic ? null : s.needCount,
        people: isPublic ? [] : crew.filter((c) => c.stationId === s.id).map((c) => ({ name: c.name, rank: c.rank, role: c.role })),
      })),
  };
}
export type PresentData = Awaited<ReturnType<typeof presentPayload>>;

export async function setPublicLink(e: EventRow, enable: boolean): Promise<string | null> {
  const token = enable ? (e.opsPublicToken ?? randomBytes(9).toString("base64url")) : null;
  await db.update(events).set({ opsPublicToken: token }).where(eq(events.id, e.id));
  return token;
}

export async function eventByPublicToken(token: string): Promise<EventRow | undefined> {
  if (!/^[A-Za-z0-9_-]{8,40}$/.test(token)) return undefined;
  const [e] = await db.select().from(events).where(eq(events.opsPublicToken, token)).limit(1);
  return e && e.opsEnabledAt ? e : undefined;
}
