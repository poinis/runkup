import type { Metadata } from "next";
import { redirect } from "next/navigation";
import type { LngLat } from "@/lib/ops-geo";
import { controlStatus, listIncidents, scopeIncidents, scopeStatus } from "@/services/ops-control";
import { listDistanceRoutes } from "@/services/routes";
import { loadOpsPageView } from "../load";
import { ControlRoom } from "./control-room";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "ห้องควบคุม · ห้องควบคุมวันงาน" };

export default async function OpsControlPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { event, access, teams } = await loadOpsPageView(id, "control", "/control");
  if (!event.opsEnabledAt) redirect(`/ops/${event.id}`);
  const [status, incidents, routes] = await Promise.all([controlStatus(event), listIncidents(event.id), listDistanceRoutes(event.id)]);
  return (
    <ControlRoom
      eventId={event.id}
      routes={routes.map((r) => r.coordinates as LngLat[])}
      initial={JSON.parse(JSON.stringify(access === "viewer" ? scopeStatus(status, teams) : status))}
      initialIncidents={JSON.parse(JSON.stringify(access === "viewer" ? scopeIncidents(incidents, teams) : incidents))}
      isOrganizer={access === "organizer"}
      readOnly={access === "viewer"}
    />
  );
}
