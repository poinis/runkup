import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { listStations } from "@/services/ops-stations";
import { listApplications, openPositions, settingsOf } from "@/services/ops-volunteer";
import { loadOpsPage } from "../load";
import { eventTeams } from "@/services/ops-teams";
import { VolunteersBoard } from "./volunteers-board";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "อาสาสมัคร · ห้องควบคุมวันงาน" };

export default async function OpsVolunteersPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { event, access } = await loadOpsPage(id, "/volunteers");
  if (!event.opsEnabledAt) redirect(`/ops/${event.id}`);
  const isOrg = access === "organizer";
  const [positions, applications, stations, teams] = await Promise.all([openPositions(event.id), listApplications(event, isOrg ? "organizer" : "controller"), listStations(event.id), eventTeams(event.id)]);
  return (
    <VolunteersBoard
      eventId={event.id}
      slug={event.slug}
      url={`${process.env.APP_URL ?? "https://runkup.com"}/e/${event.slug}/volunteer`}
      published={event.status === "published"}
      isOrganizer={isOrg}
      initial={JSON.parse(JSON.stringify({ settings: settingsOf(event), positions, applications, teams, teamInvite: isOrg ? event.opsTeamInvite : null }))}
      stations={stations.map((s) => ({ id: s.id, code: s.code, name: s.name, needCount: s.needCount, openVolunteer: s.openVolunteer }))}
    />
  );
}
