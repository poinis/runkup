import type { Metadata } from "next";
import { redirect } from "next/navigation";
import type { LngLat } from "@/lib/ops-geo";
import { opsDistances } from "@/services/ops";
import { getRoute, listDistanceRoutes } from "@/services/routes";
import { loadOpsPage } from "../load";
import { RouteEditor } from "./route-editor";
import { RouteGuides } from "./route-guides";
import { guideOf } from "@/services/ops-roads";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "เส้นทาง · ห้องควบคุมวันงาน" };

export default async function OpsRoutePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { event, access } = await loadOpsPage(id, "/route");
  if (!event.opsEnabledAt) redirect(`/ops/${event.id}`);
  const [ds, rs, whole] = await Promise.all([opsDistances(event.id), listDistanceRoutes(event.id), getRoute(event.id)]);
  const distances = ds.map((d) => {
    const r = rs.find((x) => x.distanceId === d.id);
    return { id: d.id, label: d.label, distanceM: d.distanceM, route: r ? { coordinates: r.coordinates as LngLat[], source: r.source } : null };
  });
  const first = distances.find((d) => d.route)?.route?.coordinates[0] ?? (whole?.coordinates[0] as LngLat | undefined);
  const center: LngLat = first ?? (event.lng != null && event.lat != null ? [event.lng, event.lat] : [100.5018, 13.7563]);
  return (
    <div className="-mx-4 md:mx-0">
      <RouteEditor eventId={event.id} distances={distances} eventRoute={(whole?.coordinates as LngLat[] | undefined) ?? null} center={center} canEdit={access === "organizer"} />
      <div className="px-4 md:px-0">
        <RouteGuides
          key={rs.map((r) => `${r.id}:${r.roadWaysAt?.getTime() ?? 0}`).join(",")}
          eventId={event.id}
          canEdit={access === "organizer"}
          initial={JSON.parse(
            JSON.stringify(
              ds.flatMap((d) => {
                const r = rs.find((x) => x.distanceId === d.id);
                return r ? [{ distanceId: d.id, label: d.label, guide: guideOf(r), roadsAt: r.roadWaysAt }] : [];
              }),
            ),
          )}
        />
      </div>
    </div>
  );
}
