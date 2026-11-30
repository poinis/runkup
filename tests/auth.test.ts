import { beforeEach, describe, expect, it } from "vitest";
import { api, resetDb } from "./helpers";
import { bearer, registerRunner, validRegistration, type RunnerBody } from "./fixtures";

describe("สมัครด้วยอีเมล", () => {
  beforeEach(resetDb);

  it("สมัครสำเร็จได้ Runner ID รูปแบบ RK-xxxxxx และ token ที่ใช้เรียก /me ได้", async () => {
    const { status, body } = await registerRunner();
    expect(status).toBe(201);
    expect(body.data.runner.runnerId).toMatch(/^RK-\d{6}$/);
    expect(body.data.runner.handle).toBe("oat");

    const me = await api<{ data: { runner: { runnerId: string; fullName: string } } }>(
      "GET",
      "/api/v1/me",
      undefined,
      bearer(body.data.token),
    );
    expect(me.status).toBe(200);
    expect(me.body.data.runner.runnerId).toBe(body.data.runner.runnerId);
    expect(me.body.data.runner.fullName).toBe("โอ๊ต ทดสอบ");
  });

  it("Runner ID ออกเรียงลำดับและไม่ซ้ำ", async () => {
    const a = await registerRunner();
    const b = await registerRunner({ email: "b@example.com", handle: "bee" });
    expect(a.body.data.runner.runnerId).not.toBe(b.body.data.runner.runnerId);
    const na = Number(a.body.data.runner.runnerId.slice(3));
    const nb = Number(b.body.data.runner.runnerId.slice(3));
    expect(nb).toBe(na + 1);
  });

  it("ไม่ติ๊กยินยอม PDPA สมัครไม่ได้", async () => {
    const { status, body } = await api<{ error: { code: string } }>("POST", "/api/v1/auth/email/register", {
      ...validRegistration,
      consent: false,
    });
    expect(status).toBe(400);
    expect(body.error.code).toBe("consent_required");
  });

  it("อีเมลซ้ำถูกปฏิเสธ", async () => {
    await registerRunner();
    const { status, body } = await api<{ error: { code: string } }>("POST", "/api/v1/auth/email/register", {
      ...validRegistration,
      handle: "another",
    });
    expect(status).toBe(409);
    expect(body.error.code).toBe("email_taken");
  });

  it("Handle ซ้ำถูกปฏิเสธ (ไม่สนตัวพิมพ์)", async () => {
    await registerRunner();
    const { status, body } = await api<{ error: { code: string } }>("POST", "/api/v1/auth/email/register", {
      ...validRegistration,
      email: "c@example.com",
      handle: "OAT",
    });
    expect(status).toBe(409);
    expect(body.error.code).toBe("handle_taken");
  });

  it("Handle ต้องเป็น a-z 0-9 _ ยาว 3-20", async () => {
    const { status, body } = await api<{ error: { code: string } }>("POST", "/api/v1/auth/email/register", {
      ...validRegistration,
      handle: "โอ๊ต!",
    });
    expect(status).toBe(400);
    expect(body.error.code).toBe("bad_request");
  });
});

describe("ล็อกอินด้วยอีเมล", () => {
  beforeEach(resetDb);

  it("รหัสถูกได้ token, รหัสผิดถูกปฏิเสธ", async () => {
    await registerRunner();
    const good = await api<RunnerBody>("POST", "/api/v1/auth/email/login", {
      email: "OAT@example.com",
      password: validRegistration.password,
    });
    expect(good.status).toBe(200);
    expect(good.body.data.runner.handle).toBe("oat");

    const bad = await api<{ error: { code: string } }>("POST", "/api/v1/auth/email/login", {
      email: "oat@example.com",
      password: "wrong",
    });
    expect(bad.status).toBe(401);
    expect(bad.body.error.code).toBe("invalid_credentials");
  });

  it("logout แล้ว token เดิมใช้ไม่ได้", async () => {
    const { body } = await registerRunner();
    const out = await api("POST", "/api/v1/auth/logout", undefined, bearer(body.data.token));
    expect(out.status).toBe(200);
    const me = await api("GET", "/api/v1/me", undefined, bearer(body.data.token));
    expect(me.status).toBe(401);
  });

  it("ไม่มี token เรียก /me ได้ 401", async () => {
    const me = await api<{ error: { code: string } }>("GET", "/api/v1/me");
    expect(me.status).toBe(401);
    expect(me.body.error.code).toBe("unauthorized");
  });
});

describe("โปรไฟล์ของฉัน", () => {
  beforeEach(resetDb);

  it("แก้ข้อมูลพื้นฐานและเปลี่ยน Handle ได้", async () => {
    const { body } = await registerRunner();
    const res = await api<{ data: { runner: { handle: string; nickname: string; province: string } } }>(
      "PATCH",
      "/api/v1/me",
      { handle: "oat_run", nickname: "โอ๊ตวิ่ง", province: "ชลบุรี" },
      bearer(body.data.token),
    );
    expect(res.status).toBe(200);
    expect(res.body.data.runner.handle).toBe("oat_run");
    expect(res.body.data.runner.nickname).toBe("โอ๊ตวิ่ง");
    expect(res.body.data.runner.province).toBe("ชลบุรี");
  });

  it("เปลี่ยน Handle ไปชนคนอื่นไม่ได้", async () => {
    const a = await registerRunner();
    await registerRunner({ email: "b@example.com", handle: "bee" });
    const res = await api<{ error: { code: string } }>("PATCH", "/api/v1/me", { handle: "bee" }, bearer(a.body.data.token));
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe("handle_taken");
  });

  it("บันทึกข้อมูลอ่อนไหวแล้วอ่านกลับได้เฉพาะเจ้าของ และไม่ปรากฏในโปรไฟล์สาธารณะ", async () => {
    const { body } = await registerRunner();
    const res = await api<{ data: { private: { nationalId: string; bloodType: string; emergencyName: string } } }>(
      "PATCH",
      "/api/v1/me",
      { private: { nationalId: "1234567890123", bloodType: "O", emergencyName: "แม่", emergencyPhone: "0899999999", defaultShirtSize: "L" } },
      bearer(body.data.token),
    );
    expect(res.status).toBe(200);
    expect(res.body.data.private.nationalId).toBe("1234567890123");

    const pub = await api<{ data: Record<string, unknown> }>("GET", "/api/v1/runners/oat");
    expect(pub.status).toBe(200);
    expect(JSON.stringify(pub.body)).not.toContain("1234567890123");
    expect(JSON.stringify(pub.body)).not.toContain("0812345678");
  });
});
