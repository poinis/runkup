// Strava API v3 — https://developers.strava.com/docs/
// โหมดทดสอบ: STRAVA_MOCK=1 → ไม่เรียก Strava จริง (code "mock:<athleteId>", กิจกรรมตัวอย่าง 2 รายการ)
import type { TrackPoint } from "./track";

export type StravaTokens = { accessToken: string; refreshToken: string; expiresAt: Date; athleteId: string; scope: string };
export type StravaActivitySummary = {
  id: string;
  name: string;
  type: string; // Run | TrailRun | VirtualRun | Walk | ...
  startDate: Date;
  distanceM: number;
  movingTimeSec: number;
  elapsedTimeSec: number;
  elevationGainM: number | null;
  avgHr: number | null;
  maxHr: number | null;
  calories: number | null;
  device: string | null;
  private: boolean;
};

const API = "https://www.strava.com/api/v3";
export const RUN_TYPES = new Set(["Run", "TrailRun", "VirtualRun", "Walk", "Hike"]);

function cfg() {
  const appUrl = process.env.APP_URL ?? "http://localhost:3140";
  return {
    clientId: process.env.STRAVA_CLIENT_ID,
    clientSecret: process.env.STRAVA_CLIENT_SECRET,
    redirectUri: `${appUrl}/api/v1/auth/strava/callback`,
    mock: process.env.STRAVA_MOCK === "1",
  };
}

export function stravaConfigured(): boolean {
  const c = cfg();
  return c.mock || Boolean(c.clientId && c.clientSecret);
}

export function stravaAuthorizeUrl(state: string): string {
  const c = cfg();
  if (c.mock) return `${c.redirectUri}?mock=1&state=${encodeURIComponent(state)}&code=mock:900001&scope=read,activity:read_all`;
  const p = new URLSearchParams({
    client_id: c.clientId ?? "",
    redirect_uri: c.redirectUri,
    response_type: "code",
    approval_prompt: "auto",
    scope: "read,activity:read_all",
    state,
  });
  return `https://www.strava.com/oauth/authorize?${p}`;
}

type TokenResponse = { access_token: string; refresh_token: string; expires_at: number; athlete?: { id: number }; scope?: string };

function toTokens(t: TokenResponse, athleteId?: string, scope?: string): StravaTokens {
  return {
    accessToken: t.access_token,
    refreshToken: t.refresh_token,
    expiresAt: new Date(t.expires_at * 1000),
    athleteId: String(t.athlete?.id ?? athleteId ?? ""),
    scope: t.scope ?? scope ?? "",
  };
}

export async function stravaExchangeCode(code: string, scope: string): Promise<StravaTokens> {
  const c = cfg();
  if (c.mock) {
    const athleteId = code.split(":")[1] ?? "900001";
    return { accessToken: `mock-access-${athleteId}`, refreshToken: `mock-refresh-${athleteId}`, expiresAt: new Date(Date.now() + 6 * 3600_000), athleteId, scope };
  }
  const res = await fetch(`${API.replace("/api/v3", "")}/oauth/token`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ client_id: c.clientId, client_secret: c.clientSecret, code, grant_type: "authorization_code" }),
  });
  if (!res.ok) throw new Error(`Strava token exchange failed: ${res.status} ${await res.text()}`);
  return toTokens((await res.json()) as TokenResponse, undefined, scope);
}

export async function stravaRefresh(refreshToken: string, athleteId: string, scope: string): Promise<StravaTokens> {
  const c = cfg();
  if (c.mock) return { accessToken: `mock-access-${athleteId}`, refreshToken, expiresAt: new Date(Date.now() + 6 * 3600_000), athleteId, scope };
  const res = await fetch("https://www.strava.com/oauth/token", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ client_id: c.clientId, client_secret: c.clientSecret, refresh_token: refreshToken, grant_type: "refresh_token" }),
  });
  if (!res.ok) throw new Error(`Strava refresh failed: ${res.status} ${await res.text()}`);
  return toTokens((await res.json()) as TokenResponse, athleteId, scope);
}

export async function stravaDeauthorize(accessToken: string): Promise<void> {
  if (cfg().mock) return;
  await fetch("https://www.strava.com/oauth/deauthorize", { method: "POST", headers: { authorization: `Bearer ${accessToken}` } }).catch(() => {});
}

// ---------- mock data ----------
function mockActivities(): StravaActivitySummary[] {
  const base = Math.floor((Date.now() - 10 * 86400_000) / 3_600_000) * 3_600_000; // อยู่ในช่วง 30 วันย้อนหลังเสมอ
  return [
    { id: "7001", name: "Morning Run", type: "Run", startDate: new Date(base), distanceM: 5020, movingTimeSec: 1510, elapsedTimeSec: 1600, elevationGainM: 12, avgHr: 148, maxHr: 170, calories: 350, device: "Garmin Forerunner 255", private: false },
    { id: "7002", name: "Evening Ride", type: "Ride", startDate: new Date(base + 86400_000), distanceM: 30000, movingTimeSec: 3600, elapsedTimeSec: 3700, elevationGainM: 100, avgHr: null, maxHr: null, calories: null, device: null, private: false },
    { id: "7003", name: "Long Run", type: "Run", startDate: new Date(base + 2 * 86400_000), distanceM: 15200, movingTimeSec: 5400, elapsedTimeSec: 5600, elevationGainM: 40, avgHr: 152, maxHr: 175, calories: 1000, device: "Garmin Forerunner 255", private: true },
  ];
}
function mockStreams(id: string): TrackPoint[] {
  const start = Date.parse("2026-10-20T22:30:00Z");
  const n = id === "7003" ? 150 : 50;
  const pts: TrackPoint[] = [];
  for (let i = 0; i < n; i++) pts.push({ lat: 13.73 + i * 0.001, lng: 100.5418, t: start + i * 30000, ele: 10, hr: 148 });
  return pts;
}

// ---------- API ----------
type RawActivity = {
  id: number;
  name: string;
  type?: string;
  sport_type?: string;
  start_date: string;
  distance: number;
  moving_time: number;
  elapsed_time: number;
  total_elevation_gain?: number;
  average_heartrate?: number;
  max_heartrate?: number;
  calories?: number;
  kilojoules?: number;
  device_name?: string;
  private?: boolean;
};

function toSummary(a: RawActivity): StravaActivitySummary {
  return {
    id: String(a.id),
    name: a.name,
    type: a.sport_type ?? a.type ?? "Run",
    startDate: new Date(a.start_date),
    distanceM: Math.round(a.distance ?? 0),
    movingTimeSec: Math.round(a.moving_time ?? 0),
    elapsedTimeSec: Math.round(a.elapsed_time ?? 0),
    elevationGainM: typeof a.total_elevation_gain === "number" ? Math.round(a.total_elevation_gain) : null,
    avgHr: typeof a.average_heartrate === "number" ? Math.round(a.average_heartrate) : null,
    maxHr: typeof a.max_heartrate === "number" ? Math.round(a.max_heartrate) : null,
    calories: typeof a.calories === "number" ? Math.round(a.calories) : null,
    device: a.device_name ?? null,
    private: Boolean(a.private),
  };
}

async function get<T>(accessToken: string, path: string): Promise<T> {
  const res = await fetch(`${API}${path}`, { headers: { authorization: `Bearer ${accessToken}` } });
  if (res.status === 429) throw new Error("Strava rate limit");
  if (!res.ok) throw new Error(`Strava ${path} ${res.status}: ${(await res.text()).slice(0, 200)}`);
  return (await res.json()) as T;
}

// กิจกรรมหลังเวลา after (unix sec) — เฉพาะหน้าแรก (สูงสุด 50)
export async function stravaListActivities(accessToken: string, afterUnix: number, perPage = 50): Promise<StravaActivitySummary[]> {
  if (cfg().mock) return mockActivities().filter((a) => a.startDate.getTime() / 1000 > afterUnix);
  const raw = await get<RawActivity[]>(accessToken, `/athlete/activities?after=${afterUnix}&per_page=${perPage}`);
  return raw.map(toSummary);
}

export async function stravaGetActivity(accessToken: string, id: string): Promise<StravaActivitySummary | null> {
  if (cfg().mock) return mockActivities().find((a) => a.id === id) ?? null;
  try {
    return toSummary(await get<RawActivity>(accessToken, `/activities/${id}?include_all_efforts=false`));
  } catch (e) {
    if (String(e).includes(" 404")) return null;
    throw e;
  }
}

type Streams = { latlng?: { data: [number, number][] }; time?: { data: number[] }; altitude?: { data: number[] }; heartrate?: { data: number[] }; distance?: { data: number[] } };

// streams → TrackPoint[] (เวลาเป็นวินาทีนับจาก start)
export async function stravaGetTrack(accessToken: string, id: string, startDate: Date): Promise<TrackPoint[]> {
  if (cfg().mock) return mockStreams(id);
  let s: Streams;
  try {
    s = await get<Streams>(accessToken, `/activities/${id}/streams?keys=latlng,time,altitude,heartrate,distance&key_by_type=true`);
  } catch (e) {
    if (String(e).includes(" 404")) return []; // กิจกรรมไม่มี GPS (ลู่วิ่ง)
    throw e;
  }
  const ll = s.latlng?.data ?? [];
  const t = s.time?.data ?? [];
  if (!ll.length || ll.length !== t.length) return [];
  const t0 = startDate.getTime();
  return ll.map(([lat, lng], i) => ({ lat, lng, t: t0 + t[i] * 1000, ele: s.altitude?.data[i], hr: s.heartrate?.data[i], dist: s.distance?.data[i] }));
}
