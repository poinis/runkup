import { beforeEach, describe, expect, it } from "vitest";
import { api, baseUrl, resetDb } from "./helpers";
import { bearer, createMeetup, publish, registerRunner } from "./fixtures";

// GPX รอบสวนลุม (สี่เหลี่ยมคร่าวๆ ~2.4 กม.)
const gpx = `<?xml version="1.0"?>
<gpx version="1.1" creator="test"><trk><name>Lumpini</name><trkseg>
<trkpt lat="13.7330" lon="100.5390"></trkpt>
<trkpt lat="13.7330" lon="100.5460"></trkpt>
<trkpt lat="13.7280" lon="100.5460"></trkpt>
<trkpt lat="13.7280" lon="100.5390"></trkpt>
<trkpt lat="13.7330" lon="100.5390"></trkpt>
</trkseg></trk></gpx>`;

type RouteDto = { distanceM: number; laps: number; totalM: number; source: string; coordinates: [number, number][] };

describe("Route", () => {
  beforeEach(resetDb);

  it("อัปโหลด GPX → คำนวณระยะต่อรอบ × รอบ; หน้างานสาธารณะอ่าน route ได้", async () => {
    const org = await registerRunner({ email: "org@example.com", handle: "organizer" });
    const t = org.body.data.token;
    const mu = await createMeetup(t);
    const id = mu.body.data.event.id;
    const fd = new FormData();
    fd.append("gpx", new Blob([gpx], { type: "application/gpx+xml" }), "lumpini.gpx");
    fd.append("laps", "10");
    const res = await fetch(`${baseUrl()}/api/v1/events/${id}/route`, { method: "PUT", headers: { authorization: `Bearer ${t}` }, body: fd });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { data: { route: RouteDto } };
    expect(body.data.route.source).toBe("gpx");
    expect(body.data.route.laps).toBe(10);
    expect(body.data.route.distanceM).toBeGreaterThan(2200);
    expect(body.data.route.distanceM).toBeLessThan(2700);
    expect(body.data.route.totalM).toBe(body.data.route.distanceM * 10);
    expect(body.data.route.coordinates).toHaveLength(5);

    await publish(t, id);
    const pub = await api<{ data: { route: RouteDto | null } }>("GET", `/api/v1/events/${id}/route`);
    expect(pub.body.data.route?.laps).toBe(10);
    const ev = await api<{ data: { event: { distanceM: number } } }>("GET", `/api/v1/events/${id}`);
    expect(ev.body.data.event.distanceM).toBe(body.data.route.totalM);
  });

  it("วาดเส้นทางเป็น GeoJSON ได้; Record จากเช็กชื่อใช้ระยะ Route × รอบ; ลบ Route ได้", async () => {
    const org = await registerRunner({ email: "org@example.com", handle: "organizer" });
    const t = org.body.data.token;
    const soon = new Date(Date.now() + 30 * 60_000);
    const mu = await createMeetup(t, { startsAt: soon.toISOString(), registrationClosesAt: new Date(soon.getTime() - 60_000).toISOString(), distanceM: 99999 });
    const id = mu.body.data.event.id;
    const draw = await api<{ data: { route: RouteDto } }>(
      "PUT",
      `/api/v1/events/${id}/route`,
      { coordinates: [[100.539, 13.733], [100.546, 13.733], [100.546, 13.728]], laps: 2 },
      bearer(t),
    );
    expect(draw.status).toBe(200);
    expect(draw.body.data.route.source).toBe("draw");
    const perLap = draw.body.data.route.distanceM;
    await publish(t, id);
    const me = await registerRunner();
    const reg = await api<{ data: { registration: { id: number } } }>("POST", `/api/v1/events/${id}/registrations`, {}, bearer(me.body.data.token));
    await api("POST", `/api/v1/events/${id}/attendance`, { registrationIds: [reg.body.data.registration.id] }, bearer(t));
    const prof = await api<{ data: { records: { distanceM: number }[] } }>("GET", "/api/v1/runners/oat");
    expect(prof.body.data.records[0].distanceM).toBe(perLap * 2);

    const del = await api("DELETE", `/api/v1/events/${id}/route`, undefined, bearer(t));
    expect(del.status).toBe(200);
    const after = await api<{ data: { route: RouteDto | null } }>("GET", `/api/v1/events/${id}/route`);
    expect(after.body.data.route).toBeNull();
  });

  it("คนอื่นตั้ง Route ไม่ได้; ข้อมูลผิด 400", async () => {
    const org = await registerRunner({ email: "org@example.com", handle: "organizer" });
    const other = await registerRunner();
    const mu = await createMeetup(org.body.data.token);
    const id = mu.body.data.event.id;
    expect((await api("PUT", `/api/v1/events/${id}/route`, { coordinates: [[100.5, 13.7], [100.6, 13.7]], laps: 1 }, bearer(other.body.data.token))).status).toBe(403);
    expect((await api("PUT", `/api/v1/events/${id}/route`, { coordinates: [[100.5, 13.7]], laps: 1 }, bearer(org.body.data.token))).status).toBe(400);
    expect((await api("PUT", `/api/v1/events/${id}/route`, { coordinates: [[100.5, 13.7], [100.6, 13.7]], laps: 0 }, bearer(org.body.data.token))).status).toBe(400);
  });
});
