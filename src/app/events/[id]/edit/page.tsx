import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { EventForm } from "@/components/event-form";
import { getMessages } from "@/i18n";
import { getEventByIdOrSlug, getOrganizer, roleOf, toEventDto } from "@/services/events";
import { listAddons, listDistances, toAddonDto, toDistanceDto } from "@/services/race";
import { shirtsSummary } from "@/services/shirts";
import { currentRunner } from "@/services/sessions";
import { RaceSettings } from "./race-settings";
import { StaffSettings } from "./staff-settings";
import { RouteEditor } from "./route-editor";
import { getRoute, toRouteDto } from "@/services/routes";
import { listRoles } from "@/services/roles";
import { StatusActions } from "./status-actions";

export const dynamic = "force-dynamic";

export default async function EditEventPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const runner = await currentRunner();
  if (!runner) redirect("/login");
  const event = await getEventByIdOrSlug(id);
  if (!event) notFound();
  const role = await roleOf(event.id, runner.id);
  if (role !== "organizer" && !runner.isAdmin) notFound();
  const m = getMessages();
  const dto = toEventDto(event, await getOrganizer(event.id));
  const isRace = event.type === "race";
  const [ds, as] = isRace ? await Promise.all([listDistances(event.id), listAddons(event.id)]) : [[], []];
  const shirts = isRace ? await shirtsSummary(event) : null;
  const roles = await listRoles(event.id);
  const route = await getRoute(event.id);

  return (
    <main className="mx-auto max-w-md px-4 py-6">
      <div className="mb-4 flex items-center justify-between">
        <div>
          <h1 className="text-4xl font-bold leading-none">{m.events.edit}</h1>
          <p className="mt-1 text-sm text-smoke">{m.events.status[event.status]}</p>
        </div>
        <Link href={`/e/${event.slug}`} className="text-sm font-medium text-track underline">
          {event.status === "published" ? m.events.share : "ดูตัวอย่าง"}
        </Link>
      </div>
      {event.status === "pending_approval" ? <p className="mb-4 rounded-lg bg-bib-soft px-3 py-2 text-sm">{m.race.pendingApprovalNote}</p> : null}
      {event.status === "draft" && event.reviewNote ? (
        <p className="mb-4 rounded-lg border border-danger/30 bg-danger-soft px-3 py-2 text-sm text-danger">
          {m.race.rejectedNote} {event.reviewNote}
        </p>
      ) : null}
      <StatusActions event={dto} />
      <EventForm event={dto} />
      {isRace ? (
        <div className="mt-6 flex flex-wrap gap-2 text-sm font-semibold">
          <Link href={`/events/${event.id}/summary`} className="rounded-lg border-2 border-ink px-3 py-2">{m.summary.title}</Link>
          <Link href={`/events/${event.id}/registrations`} className="rounded-lg border-2 border-ink px-3 py-2">{m.review.title}</Link>
          <Link href={`/events/${event.id}/checkin`} className="rounded-lg border-2 border-ink px-3 py-2">{m.staff.checkinPage}</Link>
        </div>
      ) : null}
      <div className="mt-6">
        <RouteEditor eventId={event.id} route={route ? toRouteDto(route) : null} pin={event.lat != null && event.lng != null ? { lat: event.lat, lng: event.lng } : null} />
      </div>
      <div className="mt-6">
        <StaffSettings eventId={event.id} roles={roles} />
      </div>
      {isRace ? (
        <div className="mt-10">
          <h2 className="mb-4 text-2xl font-bold">{m.race.settings}</h2>
          <RaceSettings event={dto} distances={ds.map(toDistanceDto)} addons={as.map(toAddonDto)} shirts={{ mode: shirts!.mode, cutoffAt: shirts!.cutoffAt, afterCutoff: shirts!.afterCutoff, sizes: shirts!.sizes }} />
        </div>
      ) : null}
    </main>
  );
}
