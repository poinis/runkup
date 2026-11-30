import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getMessages } from "@/i18n";
import { fmtDateTime } from "@/lib/format";
import { getEventByIdOrSlug, roleOf } from "@/services/events";
import { listEventRegistrations } from "@/services/registrations";
import { currentRunner } from "@/services/sessions";
import { AttendanceForm } from "./attendance-form";

export const dynamic = "force-dynamic";

// รายชื่อผู้เข้าร่วม + เช็กชื่อ (organizer/staff)
export default async function ParticipantsPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const runner = await currentRunner();
  if (!runner) redirect("/login");
  const event = await getEventByIdOrSlug(id);
  if (!event) notFound();
  const role = await roleOf(event.id, runner.id);
  if (!role && !runner.isAdmin) notFound();
  const m = getMessages();
  const regs = await listEventRegistrations(event.id);
  const active = regs.filter((r) => ["confirmed", "pending_payment", "pending_review"].includes(r.status));

  return (
    <main className="mx-auto max-w-2xl px-4 py-6">
      <p className="text-sm text-smoke">
        <Link href={`/e/${event.slug}`} className="underline">
          {event.title}
        </Link>
      </p>
      <h1 className="mb-1 text-4xl font-bold leading-none">{m.checkin.title}</h1>
      <p className="mb-5 text-sm text-smoke">
        {active.length} {m.events.participants} · {fmtDateTime(event.startsAt)}
      </p>
      {active.length === 0 ? (
        <p className="rounded-[var(--radius-card)] border border-dashed border-ink/30 p-8 text-center text-smoke">ยังไม่มีใครสมัคร</p>
      ) : (
        <AttendanceForm eventId={event.id} rows={active.filter((r) => r.status === "confirmed")} />
      )}
    </main>
  );
}
