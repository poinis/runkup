import { beforeEach, describe, expect, it } from "vitest";
import { api, resetDb } from "./helpers";
import { bearer, registerRunner } from "./fixtures";

type Dir = { total: number; people: { runnerId: number; handle: string; phone: string; inPool: string | null; stats: { came: number } }[]; provinces: string[] };

describe("Ops Room — อาสาทั้งระบบ (ยินยอมเอง)", () => {
  beforeEach(resetDb);

  it("เห็นเฉพาะคนที่ยินยอม; ยกเลิกแล้วหาย; ทีมงานเท่านั้นที่ดูได้; เพิ่มเข้าคลังทีม", async () => {
    const lead = (await registerRunner({ email: "m@example.com", handle: "montira" })).body.data.token;
    const team = (await api<{ data: { team: { id: number } } }>("POST", "/api/v1/ops/teams", { name: "ทีม A" }, bearer(lead))).body.data.team.id;
    const a = (await registerRunner({ email: "a@example.com", handle: "alice", fullName: "อลิส ใจดี" })).body.data.token;
    const b = (await registerRunner({ email: "b@example.com", handle: "bob" })).body.data.token;
    const out = (await registerRunner({ email: "x@example.com", handle: "outsider" })).body.data.token;
    const dir = async (q = "") => (await api<{ data: Dir }>("GET", `/api/v1/ops/teams/${team}/directory${q}`, undefined, bearer(lead))).body.data;

    // ค่าเริ่มต้น: ไม่มีใครแสดง (opt-in)
    expect((await dir()).total).toBe(0);
    const c0 = await api<{ data: { on: boolean; text: string } }>("GET", "/api/v1/me/volunteer/directory", undefined, bearer(a));
    expect(c0.body.data.on).toBe(false);
    expect(c0.body.data.text).toContain("ไม่รวมบัญชีธนาคาร");

    await api("PUT", "/api/v1/me/volunteer/directory", { on: true }, bearer(a));
    const d1 = await dir();
    expect(d1.people.map((p) => p.handle)).toEqual(["alice"]);
    expect(d1.people[0]).toMatchObject({ inPool: null, stats: { came: 0 } });
    expect(d1.people[0].phone).toBeTruthy();
    expect(JSON.stringify(d1)).not.toMatch(/bank|account|score/i);
    expect((await dir("?q=อลิส")).total).toBe(1);
    expect((await dir("?q=@bob")).total).toBe(0);

    // คนนอกทีมดูไม่ได้
    expect((await api("GET", `/api/v1/ops/teams/${team}/directory`, undefined, bearer(out))).status).toBe(404);

    // เพิ่มเข้าคลังทีม → อยู่ในคลัง (รับแล้ว)
    const aid = d1.people[0].runnerId;
    expect((await api("POST", `/api/v1/ops/teams/${team}/directory/${aid}`, undefined, bearer(lead))).status).toBe(201);
    expect((await dir()).people[0].inPool).toBe("approved");
    const pool = (await api<{ data: { pool: { handle: string; status: string }[] } }>("GET", `/api/v1/ops/teams/${team}/pool`, undefined, bearer(lead))).body.data.pool;
    expect(pool.map((p) => [p.handle, p.status])).toEqual([["alice", "approved"]]);

    // ยกเลิกยินยอม → หายจากรายชื่อ เพิ่มไม่ได้อีก (แต่คลังทีมเดิมยังอยู่)
    await api("PUT", "/api/v1/me/volunteer/directory", { on: false }, bearer(a));
    expect((await dir()).total).toBe(0);
    expect((await api("POST", `/api/v1/ops/teams/${team}/directory/${aid}`, undefined, bearer(lead))).status).toBe(404);
    expect((await api<{ data: { pool: unknown[] } }>("GET", `/api/v1/ops/teams/${team}/pool`, undefined, bearer(lead))).body.data.pool).toHaveLength(1);

    // คนที่ไม่ยินยอมเพิ่มจากรายชื่อไม่ได้
    await api("PUT", "/api/v1/me/volunteer/directory", { on: true }, bearer(b));
    const bobId = (await dir("?q=bob")).people[0].runnerId;
    await api("PUT", "/api/v1/me/volunteer/directory", { on: false }, bearer(b));
    expect((await api("POST", `/api/v1/ops/teams/${team}/directory/${bobId}`, undefined, bearer(lead))).status).toBe(404);
  });
});
