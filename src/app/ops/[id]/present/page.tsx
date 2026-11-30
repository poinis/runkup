import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Present } from "@/components/ops/present";
import { presentPayload } from "@/services/ops-present";
import { loadOpsPageView } from "../load";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "นำเสนอ · ห้องควบคุมวันงาน" };

// โหมดนำเสนอสำหรับประชุมทีม/ผู้สนับสนุน (เห็นชื่อทีมงานในแต่ละจุด) · ?auto=10 เล่นอัตโนมัติ · ?replay=10K เล่นเส้นทาง
export default async function OpsPresentPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ auto?: string; replay?: string }> }) {
  const { id } = await params;
  const sp = await searchParams;
  const { event, access, teams } = await loadOpsPageView(id, "present", "/present");
  if (!event.opsEnabledAt) redirect(`/ops/${event.id}`);
  const data = await presentPayload(event, false, teams);
  return <Present data={JSON.parse(JSON.stringify(data))} initialAuto={sp.auto ? Number(sp.auto) || 10 : null} initialReplay={sp.replay ?? null} backHref={access === "viewer" ? undefined : `/ops/${event.id}`} />;
}
