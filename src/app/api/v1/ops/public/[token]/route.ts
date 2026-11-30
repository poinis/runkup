import { ApiError, handler, ok } from "@/lib/api";
import { eventByPublicToken, presentPayload } from "@/services/ops-present";

export const dynamic = "force-dynamic";

// GET — ข้อมูลหน้านำเสนอสาธารณะ (ไม่ต้องล็อกอิน, ไม่มีชื่อ/เบอร์ทีมงาน)
export const GET = handler(async (_req, ctx: { params: Promise<{ token: string }> }) => {
  const { token } = await ctx.params;
  const e = await eventByPublicToken(token);
  if (!e) throw new ApiError(404, "not_found", "ลิงก์นี้ถูกปิดหรือไม่ถูกต้อง");
  return ok(await presentPayload(e, true));
});
