import { describe, expect, it } from "vitest";
import { bibRangeIssues, formatBib } from "../src/lib/bib";

const d = (label: string, bibPrefix: string | null, bibStart: number, quota: number, bibDigits = 4) => ({ label, bibPrefix, bibStart, quota, bibDigits });

describe("เลข BIB", () => {
  it("เติม 0 ตามจำนวนหลัก", () => {
    expect(formatBib("5", 1, 4)).toBe("50001");
    expect(formatBib(null, 7, 3)).toBe("007");
    expect(formatBib("H", 12, 6)).toBe("H000012");
  });

  it("ช่วงแยกกัน = ไม่มีปัญหา", () => {
    expect(bibRangeIssues([d("5K", "5", 1, 500), d("10K", "1", 1, 500)])).toEqual([]);
    expect(bibRangeIssues([d("5K", null, 5001, 999), d("10K", null, 1001, 999)])).toEqual([]);
    expect(bibRangeIssues([d("5K", "A", 1, 100), d("10K", "B", 1, 100)])).toEqual([]);
  });

  it("prefix เดียวกันช่วงทับกัน → ชน", () => {
    const issues = bibRangeIssues([d("5K", null, 1001, 600), d("10K", null, 1500, 100)]);
    expect(issues).toHaveLength(1);
    expect(issues[0]).toContain("1500");
  });

  it("prefix ต่างแต่ได้สตริงเดียวกัน → ชน (5 + 0001 = 50001)", () => {
    const issues = bibRangeIssues([d("5K", "5", 1, 100), d("10K", null, 50001, 10, 5)]);
    expect(issues).toHaveLength(1);
    expect(issues[0]).toContain("50001");
  });

  it("เลขท้ายเกินจำนวนหลัก → เตือน", () => {
    const issues = bibRangeIssues([d("ฟูล", null, 9500, 1000, 4)]);
    expect(issues[0]).toContain("10499");
    expect(bibRangeIssues([d("ฟูล", null, 9500, 1000, 5)])).toEqual([]);
  });
});
