import { ApiError, handler } from "@/lib/api";

export const dynamic = "force-dynamic";

// PATCH /api/v1/registrations/:id/shirt — ปิดแล้ว: นักวิ่งเปลี่ยนไซซ์เสื้อเองหลังสมัครไม่ได้ (ติดต่อผู้จัด)
export const PATCH = handler(async () => {
  throw new ApiError(403, "shirt_change_disabled", "เปลี่ยนไซซ์เสื้อหลังสมัครไม่ได้ กรุณาติดต่อผู้จัด");
});
