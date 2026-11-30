import Link from "next/link";
import { redirect } from "next/navigation";
import { EventCard } from "@/components/event-card";
import { getMessages } from "@/i18n";
import { listMyEvents } from "@/services/events";
import { currentRunner } from "@/services/sessions";

export const dynamic = "force-dynamic";

export default async function MyEventsPage() {
  const runner = await currentRunner();
  if (!runner) redirect("/login");
  const m = getMessages();
  const events = await listMyEvents(runner.id);
  return (
    <main className="mx-auto max-w-2xl px-4 py-6">
      <div className="mb-4 flex items-center justify-between">
        <h1 className="text-4xl font-bold leading-none">{m.events.mine}</h1>
        <Link href="/events/new" className="rounded-lg bg-track px-4 py-2 text-sm font-semibold text-primary-fg">
          + {m.events.create}
        </Link>
      </div>
      {events.length === 0 ? (
        <p className="rounded-[var(--radius-card)] border border-dashed border-ink/30 p-8 text-center text-smoke">{m.events.empty}</p>
      ) : (
        <div className="space-y-3">
          {events.map((e) => (
            <EventCard key={e.id} event={e} href={`/events/${e.id}/edit`} />
          ))}
        </div>
      )}
    </main>
  );
}
