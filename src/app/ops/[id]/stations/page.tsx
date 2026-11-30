import type { Metadata } from "next";
import { redirect } from "next/navigation";
import type { LngLat } from "@/lib/ops-geo";
import { opsDistances } from "@/services/ops";
import { listTeams } from "@/services/ops-crew";
import { listStations, toStationDto } from "@/services/ops-stations";
import { listDistanceRoutes } from "@/services/routes";
import { loadOpsPage } from "../load";
import { StationsBoard } from "./stations-board";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "จุดประจำการ · ห้องควบคุมวันงาน" };

export default async function OpsStationsPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { event, access } = await loadOpsPage(id, "/stations");
  if (!event.opsEnabledAt) redirect(`/ops/${event.id}`);
  const [ds, rs, st, teams] = await Promise.all([opsDistances(event.id), listDistanceRoutes(event.id), listStations(event.id), listTeams(event.id)]);
  const distances = ds.map((d) => ({ id: d.id, label: d.label, coords: ((rs.find((r) => r.distanceId === d.id)?.coordinates ?? []) as LngLat[]) }));
  const first = distances.find((d) => d.coords.length)?.coords[0] ?? (st[0] ? ([st[0].lng, st[0].lat] as LngLat) : undefined);
  const center: LngLat = first ?? (event.lng != null && event.lat != null ? [event.lng, event.lat] : [100.5018, 13.7563]);
  return <StationsBoard eventId={event.id} distances={distances} initial={st.map(toStationDto)} center={center} canEdit={access === "organizer"} teams={teams} />;
}
