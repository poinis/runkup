import Link from "next/link";
import { getMessages } from "@/i18n";
import { fmtDateTime } from "@/lib/format";
import { listEventsForAdmin } from "@/services/admin";
import { AdminAction } from "../admin-action";

export const dynamic = "force-dynamic";

export default async function AdminEventsPage({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  const { status } = await searchParams;
  const m = getMessages();
  const events = await listEventsForAdmin(status || undefined);
  return (
    <main className="mx-auto max-w-2xl px-4 py-6">
      <h1 className="mb-4 text-4xl font-bold leading-none">{m.admin.events}</h1>
      <div className="mb-4 flex flex-wrap gap-1 text-xs">
        {["", "published", "pending_approval", "draft", "closed", "cancelled", "suspended"].map((s) => (
          <Link key={s} href={`/admin/events${s ? `?status=${s}` : ""}`} className={`rounded-full px-2.5 py-1 ${(status ?? "") === s ? "bg-ink text-bone" : "border border-ink/20"}`}>
            {s ? m.events.status[s] : m.review.all}
          </Link>
        ))}
      </div>
      <ul className="divide-y divide-bone-2 border-y border-bone-2 text-sm">
        {events.map((e) => (
          <li key={e.id} className="flex items-center justify-between gap-3 py-3">
            <div className="min-w-0">
              <Link href={`/e/${e.slug}`} className="font-semibold underline">
                {e.title}
              </Link>
              <div className="text-xs text-smoke">
                {m.events.status[e.status]} · {fmtDateTime(e.startsAt)} · @{e.organizer?.handle} · {e.type}
              </div>
            </div>
            {e.status !== "suspended" && e.status !== "cancelled" ? (
              <AdminAction url={`/api/v1/admin/events/${e.id}/suspend`} label={m.admin.suspend} danger askNote />
            ) : null}
          </li>
        ))}
      </ul>
    </main>
  );
}
