import { notFound, redirect } from "next/navigation";
import { getEventByIdOrSlug } from "@/services/events";
import { cookies } from "next/headers";
import { opsAccessOf, type OpsAccess } from "@/services/ops";
import { viewerCookieName, viewerLink, type SharePage, type ShareLinkRow } from "@/services/ops-share";
import { currentRunner } from "@/services/sessions";

// โหลดงาน + สิทธิ์ Ops Room สำหรับหน้าเว็บใต้ /ops/<id> (ไม่มีสิทธิ์ = ไม่พบ)
export async function loadOpsPage(id: string, path = "") {
  const runner = await currentRunner();
  if (!runner) redirect(`/login?next=${encodeURIComponent(`/ops/${id}${path}`)}`);
  const event = await getEventByIdOrSlug(id);
  if (!event) notFound();
  const access = await opsAccessOf(event.id, runner);
  if (!access) notFound();
  return { runner, event, access };
}

// หน้าที่ลิงก์ดูอย่างเดียวเปิดได้: ผู้จัด/ผู้ควบคุมที่ล็อกอิน หรือ cookie ลิงก์ดูของงานนี้ (ต้องมี page ในลิงก์)
// page = null → แค่ตรวจว่ามีสิทธิ์อย่างใดอย่างหนึ่ง (ใช้ใน layout)
export async function loadOpsPageView(id: string, page: SharePage | null, path = "") {
  const runner = await currentRunner();
  const event = await getEventByIdOrSlug(id);
  if (!event) notFound();
  const access = runner ? await opsAccessOf(event.id, runner) : null;
  if (access) return { event, access: access as OpsAccess | "viewer", link: null as ShareLinkRow | null, teams: null as string[] | null };
  const link = event.opsEnabledAt ? await viewerLink(event.id, (await cookies()).get(viewerCookieName(event.id))?.value) : null;
  if (link && (!page || link.pages.includes(page))) return { event, access: "viewer" as const, link, teams: link.teams ?? null };
  if (!runner) redirect(`/login?next=${encodeURIComponent(`/ops/${id}${path}`)}`);
  notFound();
}
