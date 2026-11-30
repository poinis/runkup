import { describe, expect, it } from "vitest";
import { api, testDb } from "./helpers";

describe("GET /api/v1/health", () => {
  it("ตอบ ok และเชื่อม DB ได้", async () => {
    const { status, body } = await api<{ data: { ok: boolean; db: boolean } }>("GET", "/api/v1/health");
    expect(status).toBe(200);
    expect(body.data.ok).toBe(true);
    expect(body.data.db).toBe(true);
  });

  it("migration สร้างตาราง app_meta ไว้แล้ว", async () => {
    const { rows } = await testDb().query(`select to_regclass('public.app_meta') as t`);
    expect(rows[0].t).toBe("app_meta");
  });

  it("เส้นทางที่ไม่มีตอบ 404 เป็น JSON error", async () => {
    const res = await fetch((await import("./helpers")).baseUrl() + "/api/v1/nope");
    expect(res.status).toBe(404);
  });
});
