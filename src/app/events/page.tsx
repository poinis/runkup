import Link from "next/link";
import { EventCard } from "@/components/event-card";
import { getMessages } from "@/i18n";
import { listPublicEvents, type EventType } from "@/services/events";
import { currentRunner } from "@/services/sessions";

export const dynamic = "force-dynamic";

type Search = { type?: string; province?: string };

export default async function EventsPage({ searchParams }: { searchParams: Promise<Search> }) {
  const m = getMessages();
  const sp = await searchParams;
  const type = (["race", "meetup", "virtual"] as const).find((t) => t === sp.type) as EventType | undefined;
  const [events, runner] = await Promise.all([listPublicEvents({ type, province: sp.province || undefined }), currentRunner()]);

  const tabs: { key: string; label: string }[] = [
    { key: "", label: m.events.filterAll },
    { key: "meetup", label: m.events.typeMeetup },
    { key: "race", label: m.events.typeRace },
    { key: "virtual", label: m.events.typeVirtual },
  ];
  const tabHref = (key: string) =>
    `/events${key ? `?type=${key}` : ""}${sp.province ? `${key ? "&" : "?"}province=${encodeURIComponent(sp.province)}` : ""}`;

  return (
    <main className="mx-auto max-w-2xl px-4 py-6">
      <div className="mb-5 flex items-end justify-between">
        <h1 className="text-4xl font-bold leading-none">{m.events.listTitle}</h1>
        <Link href={runner ? "/events/new" : "/login"} className="rounded-full bg-lime px-4 py-2 text-sm font-semibold text-navy">
          + {m.events.create}
        </Link>
      </div>

      <form className="mb-5 flex flex-wrap items-center gap-2" method="get">
        <div className="flex gap-1 overflow-x-auto rounded-xl bg-surface-2 p-1">
          {tabs.map((t) => {
            const active = (sp.type ?? "") === t.key;
            return (
              <Link
                key={t.key}
                href={tabHref(t.key)}
                className={`whitespace-nowrap rounded-lg px-3 py-1.5 text-sm font-semibold ${active ? "bg-surface text-ink shadow-sm" : "text-smoke hover:text-ink"}`}
              >
                {t.label}
              </Link>
            );
          })}
        </div>
        {type ? <input type="hidden" name="type" value={type} /> : null}
        <input
          name="province"
          aria-label={m.events.filterProvince}
          defaultValue={sp.province ?? ""}
          placeholder={m.events.filterProvince}
          className="w-36 rounded-xl border border-bone-2 bg-surface px-3 py-2 text-sm outline-none focus:border-bib"
        />
      </form>

      {events.length === 0 ? (
        <p className="rounded-[var(--radius-card)] border border-dashed border-ink/30 p-8 text-center text-smoke">{m.events.empty}</p>
      ) : (
        <div className="space-y-3">
          <h2 className="sr-only">{m.events.listTitle}</h2>
          {events.map((e) => (
            <EventCard key={e.id} event={e} />
          ))}
        </div>
      )}
    </main>
  );
}
