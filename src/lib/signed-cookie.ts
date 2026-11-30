import { createHmac, timingSafeEqual } from "node:crypto";

// cookie ค่าเซ็นด้วย HMAC (ใช้ ENCRYPTION_KEY) สำหรับ state ของ OAuth และโปรไฟล์ LINE ที่รอสมัคร
function key(): string {
  const k = process.env.ENCRYPTION_KEY;
  if (!k) throw new Error("ENCRYPTION_KEY is not set");
  return k;
}

export function signValue(payload: unknown, ttlSeconds: number): string {
  const body = Buffer.from(JSON.stringify({ p: payload, exp: Date.now() + ttlSeconds * 1000 })).toString("base64url");
  const sig = createHmac("sha256", key()).update(body).digest("base64url");
  return `${body}.${sig}`;
}

export function readSigned<T>(value: string | undefined): T | undefined {
  if (!value) return undefined;
  const [body, sig] = value.split(".");
  if (!body || !sig) return undefined;
  const expected = createHmac("sha256", key()).update(body).digest("base64url");
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return undefined;
  const parsed = JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as { p: T; exp: number };
  if (parsed.exp < Date.now()) return undefined;
  return parsed.p;
}
