import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { DISTANCE_COLORS, type LngLat } from "@/lib/ops-geo";
import { listLandmarks } from "@/services/ops-landmarks";
import { listStations } from "@/services/ops-stations";
import { listDistanceRoutes } from "@/services/routes";
import { loadOpsPage } from "../load";
import { LandmarksEditor } from "./landmarks-editor";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "แลนด์มาร์ก · ห้องควบคุมวันงาน" };

export default async function OpsLandmarksPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { event, access } = await loadOpsPage(id, "/landmarks");
  if (!event.opsEnabledAt) redirect(`/ops/${event.id}`);
  const [landmarks, routes, stations] = await Promise.all([listLandmarks(event.id), listDistanceRoutes(event.id), listStations(event.id)]);
  return (
    <LandmarksEditor
      eventId={event.id}
      canEdit={access === "organizer"}
      initial={landmarks}
      routes={routes.map((r, i) => ({ color: DISTANCE_COLORS[i % DISTANCE_COLORS.length], coords: r.coordinates as LngLat[] }))}
      stations={stations.map((s) => [s.lng, s.lat] as LngLat)}
    />
  );
}
