import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getMessages } from "@/i18n";
import { getEventByIdOrSlug, roleOf } from "@/services/events";
import { currentRunner } from "@/services/sessions";
import { CheckinConsole } from "./checkin-console";

export const dynamic = "force-dynamic";

// หน้าเช็กอิน/รับของสำหรับ staff (มือถือ): ค้นหา หรือสแกน QR
export default async function CheckinPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const runner = await currentRunner();
  if (!runner) redirect("/login");
  const event = await getEventByIdOrSlug(id);
  if (!event) notFound();
  const role = await roleOf(event.id, runner.id);
  if (!role && !runner.isAdmin) notFound();
  const m = getMessages();
  return (
    <main className="mx-auto max-w-md px-4 py-6">
      <p className="text-sm text-smoke">
        <Link href={`/e/${event.slug}`} className="underline">
          {event.title}
        </Link>
      </p>
      <h1 className="mb-4 text-4xl font-bold leading-none">{m.staff.checkinPage}</h1>
      <CheckinConsole eventId={event.id} />
    </main>
  );
}
