import { ApiError } from "./api";

// Rate limit แบบ in-memory ต่อ process (sliding window ง่ายๆ): พอสำหรับเซิร์ฟเวอร์เดียวหลัง Caddy
// key = ชื่อ bucket + IP (จาก X-Forwarded-For ที่ Caddy ใส่ให้)
type Bucket = { hits: number[]; };
const buckets = new Map<string, Bucket>();
let lastSweep = Date.now();

export function clientIp(req: Request): string {
  const xff = req.headers.get("x-forwarded-for");
  if (xff) return xff.split(",")[0].trim();
  return req.headers.get("x-real-ip") ?? "local";
}

function sweep(now: number) {
  if (now - lastSweep < 60_000) return;
  lastSweep = now;
  for (const [k, b] of buckets) {
    b.hits = b.hits.filter((t) => now - t < 3_600_000);
    if (!b.hits.length) buckets.delete(k);
  }
}

// โยน 429 เมื่อเกิน limit ครั้งใน windowMs; ปิดได้ด้วย RATE_LIMIT=off (dev/test)
export function rateLimit(req: Request, name: string, limit: number, windowMs: number): void {
  if (process.env.RATE_LIMIT === "off") return;
  // โหมดทดสอบ: จำกัดเฉพาะ IP ทดสอบ 203.0.113.x เพื่อไม่กระทบ test อื่นที่ยิงถี่
  if (process.env.RATE_LIMIT === "test-only" && !clientIp(req).startsWith("203.0.113.")) return;
  const now = Date.now();
  sweep(now);
  const key = `${name}:${clientIp(req)}`;
  const b = buckets.get(key) ?? { hits: [] };
  b.hits = b.hits.filter((t) => now - t < windowMs);
  if (b.hits.length >= limit) {
    const retry = Math.ceil((windowMs - (now - b.hits[0])) / 1000);
    throw new ApiError(429, "rate_limited", `ลองใหม่ในอีก ${retry} วินาที`);
  }
  b.hits.push(now);
  buckets.set(key, b);
}

export const LIMITS = {
  login: { limit: 20, windowMs: 10 * 60_000 },
  register: { limit: 10, windowMs: 60 * 60_000 },
  lineStart: { limit: 30, windowMs: 10 * 60_000 },
  upload: { limit: 60, windowMs: 60 * 60_000 },
  // นำเข้าประวัติทั้งก้อน (เช่นไฟล์ส่งออก Strava) ทีละกิจกรรม
  import: { limit: 3000, windowMs: 60 * 60_000 },
  // หน้าเช็กอินภาคสนาม (ไม่ต้องล็อกอิน): ลองรหัสจุด / แจ้งเหตุ
  opsCode: { limit: 30, windowMs: 10 * 60_000 },
  opsIncident: { limit: 20, windowMs: 10 * 60_000 },
  registration: { limit: 30, windowMs: 10 * 60_000 },
} as const;
