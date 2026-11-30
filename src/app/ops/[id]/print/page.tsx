import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { presentPayload } from "@/services/ops-present";
import { planDistances } from "@/services/ops-plan";
import { loadOpsPage } from "../load";
import { PrintSheet } from "./print-sheet";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "พิมพ์ผัง A3 · ห้องควบคุมวันงาน" };

// ผังจุดประจำการ A3 แนวนอน สำหรับประชุมก่อนงาน: หน้าแรกแผนที่ทั้งเส้นทาง หน้าถัดไปตารางรายจุดแยกทีม
export default async function OpsPrintPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { event } = await loadOpsPage(id, "/print");
  if (!event.opsEnabledAt) redirect(`/ops/${event.id}`);
  const [data, ds] = await Promise.all([presentPayload(event, false), planDistances(event.id)]);
  const runners = ds.reduce((s, d) => s + d.runners, 0);
  return <PrintSheet data={JSON.parse(JSON.stringify(data))} runners={runners} />;
}
