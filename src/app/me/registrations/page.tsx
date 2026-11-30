import Link from "next/link";
import { redirect } from "next/navigation";
import { EventCard } from "@/components/event-card";
import { getMessages } from "@/i18n";
import { listMyRegistrations } from "@/services/registrations";
import { currentRunner } from "@/services/sessions";

export const dynamic = "force-dynamic";

// งานที่ฉันสมัคร: ทุกสถานะ เรียงตามวันจัด
export default async function MyRegistrationsPage() {
  const runner = await currentRunner();
  if (!runner) redirect("/login");
  const m = getMessages();
  const regs = await listMyRegistrations(runner.id);
  const tone: Record<string, string> = {
    confirmed: "bg-track-soft text-track-2",
    pending_payment: "bg-bib-soft text-ink",
    pending_review: "bg-bib-soft text-ink",
    cancelled: "bg-bone-2 text-smoke",
    expired: "bg-bone-2 text-smoke",
    rejected: "bg-danger-soft text-danger",
  };

  return (
    <main className="mx-auto max-w-2xl px-4 py-6">
      <h1 className="mb-5 text-4xl font-bold leading-none">{m.events.myRegistrations}</h1>
      {regs.length === 0 ? (
        <p className="rounded-[var(--radius-card)] border border-dashed border-ink/30 p-8 text-center text-smoke">
          {m.events.noRegistrations}{" "}
          <Link href="/events" className="font-medium text-track underline">
            {m.nav.events}
          </Link>
        </p>
      ) : (
        <div className="space-y-3">
          {regs.map((r) => (
            <div key={r.id} className="relative">
              {r.event ? <EventCard event={r.event} href={r.event.type !== "meetup" ? `/registrations/${r.id}` : undefined} /> : null}
              <span className={`absolute right-4 top-4 rounded px-2 py-0.5 text-xs font-semibold ${tone[r.status] ?? "bg-bone-2"}`}>
                {m.events.regStatus[r.status] ?? r.status}
              </span>
            </div>
          ))}
        </div>
      )}
    </main>
  );
}
