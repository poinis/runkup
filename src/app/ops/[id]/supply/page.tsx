import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { listDeliveries } from "@/services/ops-plan";
import { listStations } from "@/services/ops-stations";
import { loadOpsPageView } from "../load";
import { SupplyBoard } from "./supply-board";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "ส่งของ · ห้องควบคุมวันงาน" };

export default async function OpsSupplyPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { event, access, teams } = await loadOpsPageView(id, "supply", "/supply");
  if (!event.opsEnabledAt) redirect(`/ops/${event.id}`);
  const [data, stations] = await Promise.all([listDeliveries(event.id, teams), listStations(event.id)]);
  return (
    <SupplyBoard
      eventId={event.id}
      canEdit={access === "organizer"}
      initial={JSON.parse(JSON.stringify(data))}
      allStations={stations.map((s) => ({ id: s.id, code: s.code, name: s.name }))}
    />
  );
}
