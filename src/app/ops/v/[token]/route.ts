import { NextResponse } from "next/server";
import { openShareLink, VIEWER_COOKIE_DAYS, viewerCookieName } from "@/services/ops-share";

export const dynamic = "force-dynamic";

// เปิดลิงก์ดูอย่างเดียว: ตั้ง cookie ของงานนั้นแล้วพาไปหน้าแรกที่ลิงก์เห็น
export async function GET(req: Request, ctx: { params: Promise<{ token: string }> }) {
  const { token } = await ctx.params;
  const base = process.env.APP_URL ?? new URL(req.url).origin;
  const r = await openShareLink(token);
  if (!r) return new NextResponse("ลิงก์นี้ถูกยกเลิกหรือไม่ถูกต้อง ติดต่อผู้จัดงานเพื่อขอลิงก์ใหม่", { status: 404, headers: { "content-type": "text/plain; charset=utf-8" } });
  const res = NextResponse.redirect(`${base}/ops/${r.event.id}/${r.link.pages[0]}`, 303);
  res.cookies.set(viewerCookieName(r.event.id), token, { httpOnly: true, sameSite: "lax", secure: base.startsWith("https"), path: "/", maxAge: VIEWER_COOKIE_DAYS * 86400 });
  return res;
}
