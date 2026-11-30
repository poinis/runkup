import { beforeEach, describe, expect, it } from "vitest";
import { api, baseUrl, resetDb } from "./helpers";
import { bearer, createRace, registerRunner, setDistances } from "./fixtures";

type Overview = { enabled: boolean; access: string; distances: { id: number; label: string; routeM: number | null }[]; progress: { routes: number; distances: number } };
type RouteDto = { coordinates: [number, number][]; distanceM: number; source: string };

const LINE: [number, number][] = [
  [100.539, 13.733],
  [100.546, 13.733],
  [100.546, 13.728],
];

async function raceWithDistances() {
  const org = await registerRunner({ email: "org@example.com", handle: "organizer" });
  const t = org.body.data.token;
  const created = await createRace(t);
  const id = created.body.data.event.id;
  await setDistances(t, id, [
    { label: "10K", distanceM: 10000, price: 0, quota: 300 },
    { label: "5K", distanceM: 5000, price: 0, quota: 200 },
  ]);
  const ov = await api<{ data: Overview }>("GET", `/api/v1/ops/events/${id}`, undefined, bearer(t));
  return { id, t, d10: ov.body.data.distances[0].id, d5: ov.body.data.distances[1].id };
}

async function upload(token: string, path: string, name: string, text: string, type: string) {
  const fd = new FormData();
  fd.append("file", new Blob([text], { type }), name);
  const res = await fetch(`${baseUrl()}${path}`, { method: "PUT", body: fd, headers: { authorization: `Bearer ${token}` } });
  return { status: res.status, body: (await res.json()) as { data?: { route: RouteDto }; error?: { code: string } } };
}

describe("Ops Room — ฐาน + บทบาทผู้ควบคุมวันงาน", () => {
  beforeEach(resetDb);

  it("ผู้จัดเปิดได้; ผู้ควบคุมเข้าได้หลังเปิด; staff/คนนอกเข้าไม่ได้; ผู้ควบคุมไม่เห็นข้อมูลผู้สมัคร", async () => {
    const r = await raceWithDistances();
    const ctl = (await registerRunner({ email: "c@example.com", handle: "ctl" })).body.data.token;
    const stf = (await registerRunner({ email: "s@example.com", handle: "stf" })).body.data.token;
    const out = (await registerRunner({ email: "x@example.com", handle: "outsider" })).body.data.token;
    await api("POST", `/api/v1/events/${r.id}/roles`, { handle: "ctl", role: "controller" }, bearer(r.t));
    await api("POST", `/api/v1/events/${r.id}/roles`, { handle: "stf", role: "staff" }, bearer(r.t));

    const before = await api<{ data: Overview }>("GET", `/api/v1/ops/events/${r.id}`, undefined, bearer(r.t));
    expect(before.body.data).toMatchObject({ enabled: false, access: "organizer", progress: { routes: 0, distances: 2 } });
    const early = await api<{ error: { code: string } }>("GET", `/api/v1/ops/events/${r.id}`, undefined, bearer(ctl));
    expect(early.status).toBe(409);
    expect(early.body.error.code).toBe("ops_disabled");
    expect((await api("POST", `/api/v1/ops/events/${r.id}/enable`, undefined, bearer(ctl))).status).toBe(403);

    const en = await api<{ data: Overview }>("POST", `/api/v1/ops/events/${r.id}/enable`, undefined, bearer(r.t));
    expect(en.body.data.enabled).toBe(true);
    const asCtl = await api<{ data: Overview }>("GET", `/api/v1/ops/events/${r.id}`, undefined, bearer(ctl));
    expect(asCtl.body.data.access).toBe("controller");

    expect((await api("GET", `/api/v1/ops/events/${r.id}`, undefined, bearer(stf))).status).toBe(403);
    expect((await api("GET", `/api/v1/ops/events/${r.id}`, undefined, bearer(out))).status).toBe(403);
    expect((await api("GET", `/api/v1/ops/events/${r.id}`)).status).toBe(401);

    // ผู้ควบคุมไม่ได้สิทธิ์แบบ staff (รายชื่อผู้สมัคร)
    expect([403, 404]).toContain((await api("GET", `/api/v1/events/${r.id}/registrations`, undefined, bearer(ctl))).status);
    expect((await api("GET", `/api/v1/events/${r.id}/registrations`, undefined, bearer(stf))).status).toBe(200);
  });

  it("เปลี่ยนบทบาท staff → controller ได้ และถอดได้", async () => {
    const r = await raceWithDistances();
    await registerRunner({ email: "s@example.com", handle: "stf" });
    await api("POST", `/api/v1/events/${r.id}/roles`, { handle: "stf", role: "staff" }, bearer(r.t));
    const ch = await api<{ data: { roles: { handle: string; role: string }[] } }>("POST", `/api/v1/events/${r.id}/roles`, { handle: "stf", role: "controller" }, bearer(r.t));
    expect(ch.body.data.roles.find((x) => x.handle === "stf")?.role).toBe("controller");
    const rm = await api<{ data: { roles: { handle: string }[] } }>("DELETE", `/api/v1/events/${r.id}/roles`, { handle: "stf" }, bearer(r.t));
    expect(rm.body.data.roles.some((x) => x.handle === "stf")).toBe(false);
    // organizer เปลี่ยนเป็นบทบาทอื่นไม่ได้
    const self = await api<{ data: { roles: { handle: string; role: string }[] } }>("POST", `/api/v1/events/${r.id}/roles`, { handle: "organizer", role: "controller" }, bearer(r.t));
    expect(self.body.data.roles.find((x) => x.handle === "organizer")?.role).toBe("organizer");
  });
});

describe("Ops Room — Route ต่อ Distance", () => {
  beforeEach(resetDb);

  it("วาด/อ่าน/ลบเส้นทางของแต่ละระยะ; ระยะวัดจากเส้น; เส้นทางทั้งงานไม่ถูกแตะ; ผู้ควบคุมดูได้แก้ไม่ได้", async () => {
    const r = await raceWithDistances();
    await api("POST", `/api/v1/ops/events/${r.id}/enable`, undefined, bearer(r.t));
    const whole = await api("PUT", `/api/v1/events/${r.id}/route`, { coordinates: LINE, laps: 1 }, bearer(r.t));
    expect(whole.status).toBe(200);

    const put = await api<{ data: { route: RouteDto } }>("PUT", `/api/v1/ops/events/${r.id}/routes/${r.d10}`, { coordinates: [...LINE, [100.55, 13.725]] }, bearer(r.t));
    expect(put.status).toBe(200);
    expect(put.body.data.route).toMatchObject({ source: "draw" });
    expect(put.body.data.route.coordinates).toHaveLength(4);
    expect(put.body.data.route.distanceM).toBeGreaterThan(1500);

    const copy = await api<{ data: { route: RouteDto } }>("PUT", `/api/v1/ops/events/${r.id}/routes/${r.d5}`, { fromEvent: true }, bearer(r.t));
    expect(copy.body.data.route.source).toBe("event");
    expect(copy.body.data.route.coordinates).toEqual(LINE);

    const list = await api<{ data: { distances: { label: string; route: RouteDto | null }[]; eventRoute: RouteDto | null } }>("GET", `/api/v1/ops/events/${r.id}/routes`, undefined, bearer(r.t));
    expect(list.body.data.distances.map((d) => [d.label, d.route?.coordinates.length ?? 0])).toEqual([
      ["10K", 4],
      ["5K", 3],
    ]);
    expect(list.body.data.eventRoute?.coordinates).toEqual(LINE);
    const ov = await api<{ data: Overview }>("GET", `/api/v1/ops/events/${r.id}`, undefined, bearer(r.t));
    expect(ov.body.data.progress).toMatchObject({ routes: 2, distances: 2 });

    // เส้นทางทั้งงาน (หน้าสาธารณะ) ยังเป็นเส้นเดิม
    const pub = await api<{ data: { route: RouteDto | null } }>("GET", `/api/v1/events/${r.id}/route`, undefined, bearer(r.t));
    expect(pub.body.data.route?.coordinates).toEqual(LINE);

    // ผู้ควบคุม: ดูได้ แก้ไม่ได้
    const ctl = (await registerRunner({ email: "c@example.com", handle: "ctl" })).body.data.token;
    await api("POST", `/api/v1/events/${r.id}/roles`, { handle: "ctl", role: "controller" }, bearer(r.t));
    expect((await api("GET", `/api/v1/ops/events/${r.id}/routes/${r.d10}`, undefined, bearer(ctl))).status).toBe(200);
    expect((await api("PUT", `/api/v1/ops/events/${r.id}/routes/${r.d10}`, { coordinates: LINE }, bearer(ctl))).status).toBe(403);
    expect((await api("DELETE", `/api/v1/ops/events/${r.id}/routes/${r.d10}`, undefined, bearer(ctl))).status).toBe(403);

    const del = await api<{ data: { route: null } }>("DELETE", `/api/v1/ops/events/${r.id}/routes/${r.d10}`, undefined, bearer(r.t));
    expect(del.body.data.route).toBeNull();
    expect((await api<{ data: { route: RouteDto | null } }>("GET", `/api/v1/ops/events/${r.id}/routes/${r.d10}`, undefined, bearer(r.t))).body.data.route).toBeNull();
  });

  it("นำเข้า GPX และ KML; ระยะของงานอื่น = 404; เส้นสั้นเกิน = 400", async () => {
    const r = await raceWithDistances();
    await api("POST", `/api/v1/ops/events/${r.id}/enable`, undefined, bearer(r.t));
    const gpx = `<?xml version="1.0"?><gpx><trk><name>Loop</name><trkseg>${LINE.map(([lng, lat]) => `<trkpt lat="${lat}" lon="${lng}"></trkpt>`).join("")}</trkseg></trk></gpx>`;
    const g = await upload(r.t, `/api/v1/ops/events/${r.id}/routes/${r.d10}`, "loop.gpx", gpx, "application/gpx+xml");
    expect(g.status).toBe(200);
    expect(g.body.data!.route).toMatchObject({ source: "gpx" });
    expect(g.body.data!.route.coordinates).toHaveLength(3);

    const kml = `<?xml version="1.0"?><kml xmlns="http://www.opengis.net/kml/2.2"><Document><Placemark><name>5K</name><LineString><coordinates>\n${LINE.map(([lng, lat]) => `${lng},${lat},0`).join(" ")}\n</coordinates></LineString></Placemark></Document></kml>`;
    const k = await upload(r.t, `/api/v1/ops/events/${r.id}/routes/${r.d5}`, "5k.kml", kml, "application/vnd.google-earth.kml+xml");
    expect(k.status).toBe(200);
    expect(k.body.data!.route).toMatchObject({ source: "kml" });
    expect(k.body.data!.route.coordinates).toEqual(LINE);

    const other = await raceWithDistancesFor("org2@example.com", "organizer2");
    expect((await api("PUT", `/api/v1/ops/events/${r.id}/routes/${other.d10}`, { coordinates: LINE }, bearer(r.t))).status).toBe(404);
    expect((await api("PUT", `/api/v1/ops/events/${r.id}/routes/${r.d10}`, { coordinates: [LINE[0], LINE[0]] }, bearer(r.t))).status).toBe(400);
  });
});

async function raceWithDistancesFor(email: string, handle: string) {
  const org = await registerRunner({ email, handle });
  const t = org.body.data.token;
  const created = await createRace(t, { title: `Race of ${handle}` });
  const id = created.body.data.event.id;
  await setDistances(t, id, [{ label: "10K", distanceM: 10000, price: 0, quota: 10 }]);
  const ov = await api<{ data: Overview }>("GET", `/api/v1/ops/events/${id}`, undefined, bearer(t));
  return { id, t, d10: ov.body.data.distances[0].id };
}
