import { ApiError } from "@/lib/api";
import { getEventByIdOrSlug, type EventRow } from "@/services/events";
import { opsAccessOf, requireOps, type OpsAccess } from "@/services/ops";
import { viewerLinkFromRequest, type SharePage } from "@/services/ops-share";
import type { RunnerRow } from "@/services/runners";
import { requireRunner, runnerFromToken, tokenFromRequest } from "@/services/sessions";

// โหลดงาน + ตรวจสิทธิ์ Ops Room สำหรับ route handler ใต้ /api/v1/ops/events/:id/...
export async function loadOps(req: Request, id: string, need: "view" | "plan" = "view"): Promise<{ event: EventRow; runner: RunnerRow; access: OpsAccess }> {
  const runner = await requireRunner(req);
  const event = await getEventByIdOrSlug(id);
  if (!event) throw new ApiError(404, "not_found", "ไม่พบงาน");
  const access = await requireOps(event, runner, need);
  return { event, runner, access };
}

// สำหรับ endpoint ที่ลิงก์ดูอย่างเดียวเปิดได้: ผู้จัด/ผู้ควบคุมที่ล็อกอิน หรือ cookie ลิงก์ดูของงานนี้ที่มีหน้า page
// teams = ฝ่ายที่ลิงก์เห็น (null = ทั้งหมด)
export async function loadOpsView(req: Request, id: string, page: SharePage): Promise<{ event: EventRow; access: OpsAccess | "viewer"; teams: string[] | null }> {
  const event = await getEventByIdOrSlug(id);
  if (!event) throw new ApiError(404, "not_found", "ไม่พบงาน");
  const runner = await runnerFromToken(await tokenFromRequest(req));
  if (runner) {
    const access = await opsAccessOf(event.id, runner);
    if (access) {
      await requireOps(event, runner, "view");
      return { event, access, teams: null };
    }
  }
  const link = event.opsEnabledAt ? await viewerLinkFromRequest(req, event.id) : null;
  if (!link || !link.pages.includes(page)) throw new ApiError(runner ? 403 : 401, runner ? "forbidden" : "unauthorized", "ลิงก์นี้ไม่มีสิทธิ์ดูหน้านี้");
  return { event, access: "viewer", teams: link.teams ?? null };
}
