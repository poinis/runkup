import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

// POST /api/v1/webhooks/line — ตัวรับ webhook ของ LINE OA Runkup (@218nlvxu)
// ตอนนี้ RunKup ยังไม่ตอบข้อความใน LINE: รับแล้วตอบ 200 ทันที ไม่อ่าน ไม่เก็บเนื้อหา
// ถ้าจะเริ่มใช้ event (follow / message) ต้องตรวจ X-Line-Signature ด้วย channel secret
// ของ Messaging API channel (คนละตัวกับ LINE_CHANNEL_SECRET ซึ่งเป็นของ LINE Login) ก่อนเชื่อ body
export async function POST() {
  return NextResponse.json({ ok: true });
}
