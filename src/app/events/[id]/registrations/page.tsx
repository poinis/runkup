import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getMessages } from "@/i18n";
import { getEventByIdOrSlug, roleOf } from "@/services/events";
import { listEventRegistrations } from "@/services/registrations";
import { currentRunner } from "@/services/sessions";
import { ReviewList } from "./review-list";

export const dynamic = "force-dynamic";

// ผู้สมัครของงาน + ตรวจสลิป (organizer/staff) — มือถือเป็นหลัก
export default async function EventRegistrationsPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ status?: string }> }) {
  const { id } = await params;
  const { status } = await searchParams;
  const runner = await currentRunner();
  if (!runner) redirect("/login");
  const event = await getEventByIdOrSlug(id);
  if (!event) notFound();
  const role = await roleOf(event.id, runner.id);
  if (!role && !runner.isAdmin) notFound();
  const m = getMessages();
  const filter = status === "all" ? undefined : (status ?? "pending_review");
  const regs = await listEventRegistrations(event.id, filter);
  const tabs = [
    { key: "pending_review", label: m.review.queue },
    { key: "confirmed", label: m.events.regStatus.confirmed },
    { key: "pending_payment", label: m.events.regStatus.pending_payment },
    { key: "rejected", label: m.events.regStatus.rejected },
    { key: "all", label: m.review.all },
  ];
  const active = status ?? "pending_review";

  return (
    <main className="mx-auto max-w-2xl px-4 py-6">
      <p className="text-sm text-smoke">
        <Link href={`/e/${event.slug}`} className="underline">
          {event.title}
        </Link>
      </p>
      <h1 className="mb-4 text-4xl font-bold leading-none">{m.review.dashboard}</h1>
      <div className="mb-4 flex gap-1 overflow-x-auto">
        {tabs.map((t) => (
          <Link
            key={t.key}
            href={`/events/${event.id}/registrations?status=${t.key}`}
            className={`whitespace-nowrap rounded-full px-3 py-1.5 text-sm font-medium ${active === t.key ? "bg-ink text-bone" : "border border-ink/20"}`}
          >
            {t.label}
          </Link>
        ))}
      </div>
      <ReviewList rows={regs} />
    </main>
  );
}
