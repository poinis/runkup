import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { fmtDate } from "@/lib/format";
import { currentRunner } from "@/services/sessions";
import { loadTeamEvent, teamStations } from "@/services/ops-teams";
import { listApplications } from "@/services/ops-volunteer";
import { TeamEventBoard } from "./team-event-board";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "อาสาของทีมในงาน" };

export default async function TeamEventPage({ params }: { params: Promise<{ teamId: string; eventId: string }> }) {
  const { teamId, eventId } = await params;
  const runner = await currentRunner();
  if (!runner) redirect(`/login?next=/ops/teams/${teamId}/events/${eventId}`);
  const loaded = await loadTeamEvent(Number(teamId), Number(eventId), runner).catch(() => null);
  if (!loaded) notFound();
  const { team, event } = loaded;
  const [applications, stations] = await Promise.all([listApplications(event, { teamId: team.id }), teamStations(event.id)]);
  return (
    <main className="mx-auto max-w-3xl px-4 py-6">
      <p className="text-sm text-smoke">
        <Link href={`/ops/teams/${team.id}`} className="underline">
          {team.name}
        </Link>
      </p>
      <h1 className="text-2xl font-bold leading-tight">{event.title}</h1>
      <p className="text-sm text-smoke">
        {fmtDate(event.startsAt)} · {event.locationName} ·{" "}
        <Link href={`/e/${event.slug}/volunteer`} className="underline">
          หน้าสมัครอาสา
        </Link>
      </p>
      <TeamEventBoard base={`/api/v1/ops/teams/${team.id}/events/${event.id}/volunteers`} poolHref={`/ops/teams/${team.id}/pool`} initial={JSON.parse(JSON.stringify(applications))} stations={stations.map((s) => ({ ...s, openVolunteer: true }))} />
    </main>
  );
}
