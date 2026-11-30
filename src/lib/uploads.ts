import { randomBytes } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { ApiError } from "./api";

// ไฟล์อัปโหลดเก็บบนดิสก์ใต้ UPLOAD_DIR (prod: /var/lib/runkup/uploads) เสิร์ฟผ่าน /api/v1/files/* พร้อมตรวจสิทธิ์
export function uploadDir(): string {
  return process.env.UPLOAD_DIR ?? path.join(process.cwd(), "uploads");
}

const IMAGE_TYPES: Record<string, string> = { "image/jpeg": ".jpg", "image/png": ".png", "image/webp": ".webp", "image/heic": ".heic" };
export const MAX_IMAGE_BYTES = 8 * 1024 * 1024;

// ตรวจชนิดจาก magic bytes ไม่เชื่อ content-type อย่างเดียว
function sniff(buf: Buffer): string | null {
  if (buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return "image/jpeg";
  if (buf.length > 7 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "image/png";
  if (buf.length > 11 && buf.subarray(0, 4).toString() === "RIFF" && buf.subarray(8, 12).toString() === "WEBP") return "image/webp";
  if (buf.length > 11 && buf.subarray(4, 8).toString() === "ftyp" && /hei[cx]|mif1/.test(buf.subarray(8, 12).toString())) return "image/heic";
  return null;
}

// บันทึกรูปภาพ คืน path สัมพัทธ์ (เช่น records/12/ab12cd.png) ใช้เป็น key ใน DB
export async function saveImage(file: File, folder: string): Promise<string> {
  if (file.size > MAX_IMAGE_BYTES) throw new ApiError(400, "file_too_large", "ไฟล์ใหญ่เกิน 8 MB");
  const buf = Buffer.from(await file.arrayBuffer());
  const type = sniff(buf);
  if (!type) throw new ApiError(400, "invalid_file_type", "รองรับเฉพาะรูป JPG, PNG, WEBP, HEIC");
  const name = `${Date.now().toString(36)}${randomBytes(6).toString("hex")}${IMAGE_TYPES[type]}`;
  const rel = path.posix.join(folder, name);
  const abs = path.join(uploadDir(), rel);
  await fs.mkdir(path.dirname(abs), { recursive: true });
  await fs.writeFile(abs, buf);
  return rel;
}

export async function deleteFile(rel: string): Promise<void> {
  await fs.rm(path.join(uploadDir(), rel), { force: true });
}

// อ่านไฟล์เพื่อเสิร์ฟ: กัน path traversal
export async function readUpload(rel: string): Promise<{ buf: Buffer; type: string } | null> {
  const safe = path.posix.normalize(rel).replace(/^(\.\.(\/|$))+/, "");
  if (safe.includes("..") || safe.startsWith("/")) return null;
  const abs = path.join(uploadDir(), safe);
  try {
    const buf = await fs.readFile(abs);
    const ext = path.extname(abs).toLowerCase();
    const type = Object.entries(IMAGE_TYPES).find(([, e]) => e === ext)?.[0] ?? "application/octet-stream";
    return { buf, type };
  } catch {
    return null;
  }
}

// URL สาธารณะของไฟล์ (ผ่าน route ที่ตรวจสิทธิ์)
export const fileUrl = (rel: string) => `/api/v1/files/${rel}`;
