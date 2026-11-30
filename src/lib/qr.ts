import { createHmac, timingSafeEqual } from "node:crypto";

// QR ของ e-BIB: "RK1.<registrationId>.<hmac>" — ตรวจลายเซ็นด้วย ENCRYPTION_KEY กัน QR ปลอม
function key(): string {
  const k = process.env.ENCRYPTION_KEY;
  if (!k) throw new Error("ENCRYPTION_KEY is not set");
  return k;
}

export function signQr(registrationId: number): string {
  const sig = createHmac("sha256", key()).update(`ebib:${registrationId}`).digest("hex").slice(0, 16);
  return `RK1.${registrationId}.${sig}`;
}

export function verifyQr(qr: string): number | null {
  const parts = qr.trim().split(".");
  if (parts.length !== 3 || parts[0] !== "RK1") return null;
  const id = Number(parts[1]);
  if (!Number.isInteger(id) || id <= 0) return null;
  const expected = createHmac("sha256", key()).update(`ebib:${id}`).digest("hex").slice(0, 16);
  const a = Buffer.from(parts[2]);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  return id;
}
