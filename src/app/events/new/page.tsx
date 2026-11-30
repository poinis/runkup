import Link from "next/link";
import { redirect } from "next/navigation";
import { EventForm } from "@/components/event-form";
import { getMessages } from "@/i18n";
import { currentRunner } from "@/services/sessions";

export const dynamic = "force-dynamic";

// เลือกประเภทงาน → ฟอร์ม (Meetup / Race); Virtual Run มาใน ticket 17
export default async function NewEventPage({ searchParams }: { searchParams: Promise<{ type?: string }> }) {
  const runner = await currentRunner();
  if (!runner) redirect("/login");
  const m = getMessages();
  const { type } = await searchParams;

  if (type !== "meetup" && type !== "race" && type !== "virtual") {
    return (
      <main className="mx-auto max-w-md px-4 py-6">
        <h1 className="mb-5 text-4xl font-bold leading-none">{m.race.chooseType}</h1>
        <div className="space-y-3">
          <Link href="/events/new?type=meetup" className="block rounded-[var(--radius-card)] border-2 border-ink bg-surface p-5 hover:bg-bib-soft/40">
            <div className="mb-1 inline-block rounded bg-bib px-1.5 py-0.5 text-[11px] font-semibold">{m.events.typeMeetup}</div>
            <div className="text-xl font-bold">{m.events.createMeetup}</div>
            <p className="text-sm text-smoke">{m.race.meetupDesc}</p>
          </Link>
          <Link href="/events/new?type=virtual" className="block rounded-[var(--radius-card)] border-2 border-ink bg-surface p-5 hover:bg-bone-2">
            <div className="mb-1 inline-block rounded bg-ink px-1.5 py-0.5 text-[11px] font-semibold text-bone">{m.events.typeVirtual}</div>
            <div className="text-xl font-bold">{m.virtual.createVirtual}</div>
            <p className="text-sm text-smoke">{m.virtual.virtualDesc}</p>
          </Link>
          <Link href="/events/new?type=race" className="block rounded-[var(--radius-card)] border-2 border-ink bg-surface p-5 hover:bg-track-soft/50">
            <div className="mb-1 inline-block rounded bg-track px-1.5 py-0.5 text-[11px] font-semibold text-primary-fg">{m.events.typeRace}</div>
            <div className="text-xl font-bold">{m.race.createRace}</div>
            <p className="text-sm text-smoke">{m.race.raceDesc}</p>
          </Link>
        </div>
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-md px-4 py-6">
      <h1 className="mb-6 text-4xl font-bold leading-none">{type === "race" ? m.race.createRace : type === "virtual" ? m.virtual.createVirtual : m.events.createMeetup}</h1>
      <EventForm type={type} />
    </main>
  );
}
