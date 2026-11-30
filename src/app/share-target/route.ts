import { NextResponse } from "next/server";

// ปกติ service worker (public/sw.js) รับ POST /share-target เอง
// ถ้ามาถึงเซิร์ฟเวอร์ แปลว่า SW ยังไม่ทำงาน (เพิ่งติดตั้ง/ถูกล้าง) → พาไปหน้าบันทึกการซ้อมพร้อมบอกให้แชร์ใหม่
export function POST(req: Request) {
  return NextResponse.redirect(new URL("/me/activities/new?shared=missing", req.url), 303);
}

export function GET(req: Request) {
  return NextResponse.redirect(new URL("/me/activities/new", req.url), 303);
}
