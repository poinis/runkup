import { describe, expect, it } from "vitest";
import { nextFrom } from "../src/lib/liff-next";

describe("LIFF: หน้าปลายทาง", () => {
  it("อ่าน ?next และ liff.state (ทั้งแบบ query และแบบ path) กันลิงก์ออกนอกเว็บ", () => {
    expect(nextFrom("?next=/feed")).toBe("/feed");
    expect(nextFrom(`?liff.state=${encodeURIComponent("?next=/feed")}`)).toBe("/feed");
    expect(nextFrom(`?liff.state=${encodeURIComponent("/feed")}`)).toBe("/feed");
    expect(nextFrom(`?liff.state=${encodeURIComponent("?next=/me/inbox")}`)).toBe("/me/inbox");
    expect(nextFrom("")).toBe("/me");
    expect(nextFrom("?next=//evil.com")).toBe("/me");
    expect(nextFrom("?next=https://evil.com")).toBe("/me");
  });
});
