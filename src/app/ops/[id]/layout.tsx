import Link from "next/link";
import { fmtDate } from "@/lib/format";
import { loadOpsPageView } from "./load";
import { OpsTabs } from "./ops-tabs";

export const dynamic = "force-dynamic";

export default async function OpsLayout({ children, params }: { children: React.ReactNode; params: Promise<unknown> }) {
  const { id } = (await params) as { id: string };
  const { event, access, link } = await loadOpsPageView(id, null);
  return (
    <main className="mx-auto max-w-5xl px-4 pt-4 pb-6 print:max-w-none print:p-0">
      <div className="mb-2 flex items-end justify-between gap-3 print:hidden">
        <div className="min-w-0">
          <p className="truncate text-sm text-smoke">
            {link ? (
              event.title
            ) : (
              <Link href={access === "organizer" ? `/events/${event.id}/summary` : `/e/${event.slug}`} className="underline">
                {event.title}
              </Link>
            )}{" "}
            · {fmtDate(event.startsAt)}
          </p>
          <h1 className="text-2xl font-bold leading-tight md:text-3xl">ห้องควบคุมวันงาน</h1>
        </div>
        <span className={`shrink-0 rounded-md px-2 py-0.5 text-xs font-semibold ${access === "organizer" ? "bg-track text-primary-fg" : access === "viewer" ? "bg-surface-2 text-ink" : "bg-sky text-white"}`}>
          {access === "organizer" ? "ผู้จัด" : access === "viewer" ? `ดูอย่างเดียว · ${link?.label ?? ""}` : "ผู้ควบคุมวันงาน"}
        </span>
      </div>
      {event.opsEnabledAt ? <div className="print:hidden"><OpsTabs eventId={event.id} only={link ? link.pages : null} /></div> : null}
      <div className="mt-3 print:mt-0">{children}</div>
    </main>
  );
}
