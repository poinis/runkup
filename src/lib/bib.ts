// เลข BIB ของระยะ: prefix + ลำดับเติม 0 ให้ครบ digits หลัก (ใช้ทั้งฝั่ง server และหน้าตั้งค่า)
export const BIB_DIGITS_MIN = 3;
export const BIB_DIGITS_MAX = 6;
export const BIB_DIGITS_DEFAULT = 4;

export type BibRange = { label: string; bibPrefix: string | null; bibStart: number; bibDigits: number; quota: number };

export function formatBib(prefix: string | null, n: number, digits: number): string {
  return `${prefix ?? ""}${String(n).padStart(digits, "0")}`;
}

export const bibFirst = (d: BibRange) => formatBib(d.bibPrefix, d.bibStart, d.bibDigits);
export const bibLast = (d: BibRange) => formatBib(d.bibPrefix, d.bibStart + d.quota - 1, d.bibDigits);

// ตรวจช่วง BIB: เลขท้ายเกินจำนวนหลัก + ช่วงของสองระยะชนกัน (คิดเต็มโควตา) — คืนข้อความปัญหา (ว่าง = ใช้ได้)
export function bibRangeIssues(ds: BibRange[]): string[] {
  const issues: string[] = [];
  for (const d of ds) {
    const last = d.bibStart + d.quota - 1;
    if (String(last).length > d.bibDigits) {
      issues.push(`ระยะ ${d.label}: เลขสุดท้าย ${last} ยาวเกิน ${d.bibDigits} หลัก (เพิ่มจำนวนหลัก ลดโควตา หรือลดเลขเริ่ม)`);
    }
  }
  for (let i = 0; i < ds.length; i++) {
    for (let j = i + 1; j < ds.length; j++) {
      const hit = firstCollision(ds[i], ds[j]);
      if (hit) issues.push(`เลข BIB ของ ${ds[i].label} กับ ${ds[j].label} ชนกัน เช่น ${hit}`);
    }
  }
  return issues;
}

// สตริง BIB = prefix + ตัวเลข digits หลัก → สองระยะชนกันได้ก็ต่อเมื่อความยาวรวมเท่ากัน
// และ prefix ที่ยาวกว่าขึ้นต้นด้วย prefix ที่สั้นกว่า โดยส่วนที่เกินมาเป็นตัวเลขล้วน
function firstCollision(a: BibRange, b: BibRange): string | null {
  const pa = a.bibPrefix ?? "";
  const pb = b.bibPrefix ?? "";
  if (pa.length + a.bibDigits !== pb.length + b.bibDigits) return null;
  const [s, l] = pa.length <= pb.length ? [a, b] : [b, a]; // s = prefix สั้นกว่า
  const ps = s.bibPrefix ?? "";
  const pl = l.bibPrefix ?? "";
  if (!pl.startsWith(ps)) return null;
  const rest = pl.slice(ps.length);
  if (rest && !/^\d+$/.test(rest)) return null;
  // ตัวเลขของ s ที่ตรงกับ l: rest * 10^digitsL + n
  const base = rest ? Number(rest) * 10 ** l.bibDigits : 0;
  const lo = Math.max(s.bibStart, base + l.bibStart);
  const hi = Math.min(s.bibStart + s.quota - 1, base + l.bibStart + l.quota - 1);
  return lo <= hi ? formatBib(ps, lo, s.bibDigits) : null;
}
