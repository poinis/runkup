import { describe, expect, it } from "vitest";
import { api } from "./helpers";

// harness ตั้ง RATE_LIMIT=on เฉพาะชุดนี้ไม่ได้ (process เดียว) → ใช้ IP ปลอมผ่าน X-Forwarded-For แยก bucket ต่อ test
describe("rate limit", () => {
  it("login ผิดซ้ำเกิน 20 ครั้งใน 10 นาที → 429 (เฉพาะ IP นั้น)", async () => {
    const ip = { headers: { "x-forwarded-for": "203.0.113.7" } };
    let last = 0;
    for (let i = 0; i < 21; i++) {
      const r = await api<{ error?: { code: string } }>("POST", "/api/v1/auth/email/login", { email: "nobody@example.com", password: "wrong-wrong" }, ip);
      last = r.status;
      if (i < 20) expect(r.status).toBe(401);
    }
    expect(last).toBe(429);
    const other = await api("POST", "/api/v1/auth/email/login", { email: "nobody@example.com", password: "wrong-wrong" }, { headers: { "x-forwarded-for": "203.0.113.8" } });
    expect(other.status).toBe(401);
  });
});
