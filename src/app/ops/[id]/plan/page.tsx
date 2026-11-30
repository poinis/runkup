import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { planFor } from "@/services/ops-plan";
import { loadOpsPageView } from "../load";
import { PlanBoard } from "./plan-board";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "คำนวณของใช้ · ห้องควบคุมวันงาน" };

export default async function OpsPlanPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { event, access, teams, link } = await loadOpsPageView(id, "plan", "/plan");
  if (!event.opsEnabledAt) redirect(`/ops/${event.id}`);
  const plan = await planFor(event, teams);
  return <PlanBoard eventId={event.id} canEdit={access === "organizer"} pages={link ? link.pages : null} initial={JSON.parse(JSON.stringify(plan))} />;
}
