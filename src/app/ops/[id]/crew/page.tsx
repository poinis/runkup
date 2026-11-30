import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { listCrew, listTeams, toCrewDto } from "@/services/ops-crew";
import { listStations } from "@/services/ops-stations";
import { loadOpsPage } from "../load";
import { CrewBoard } from "./crew-board";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "ทีมงาน · ห้องควบคุมวันงาน" };

export default async function OpsCrewPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { event, access } = await loadOpsPage(id, "/crew");
  if (!event.opsEnabledAt) redirect(`/ops/${event.id}`);
  const [crew, teams, stations] = await Promise.all([listCrew(event.id), listTeams(event.id), listStations(event.id)]);
  return (
    <CrewBoard
      eventId={event.id}
      canEdit={access === "organizer"}
      initialCrew={crew.map(toCrewDto)}
      initialTeams={teams}
      stations={stations.map((s) => ({ id: s.id, code: s.code, name: s.name, kind: s.kind, team: s.team, needCount: s.needCount, kmMark: s.kmMark }))}
    />
  );
}
