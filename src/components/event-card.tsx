import Link from "next/link";
import { getMessages } from "@/i18n";
import { fmtKm } from "@/lib/format";
import type { toEventDto } from "@/services/events";

const m = getMessages();

const typeLabel: Record<string, string> = { race: m.events.typeRace, meetup: m.events.typeMeetup, virtual: m.events.typeVirtual };
// สีประเภทงานตาม mockup: แข่ง = ส้ม, นัดวิ่ง = เขียวมะนาว, Virtual = ฟ้า
const typeTone: Record<string, string> = { race: "bg-bib text-navy", meetup: "bg-lime text-navy", virtual: "bg-sky text-white" };

// บล็อกวันที่แบบปฏิทิน: วันเลขใหญ่ (display) + เดือน + เวลา บนพื้นสีประเภท
function DateBlock({ d, tone }: { d: Date | string; tone: string }) {
  const date = new Date(d);
  const day = new Intl.DateTimeFormat("th-TH", { day: "numeric", timeZone: "Asia/Bangkok" }).format(date);
  const month = new Intl.DateTimeFormat("th-TH", { month: "short", timeZone: "Asia/Bangkok" }).format(date);
  const time = new Intl.DateTimeFormat("th-TH", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Bangkok" }).format(date);
  return (
    <div className={`flex w-[4.25rem] shrink-0 flex-col items-center justify-center rounded-xl py-2 ${tone}`}>
      <div className="font-display text-3xl font-bold leading-none tabular-nums">{day}</div>
      <div className="text-[11px] font-semibold">{month}</div>
      <div className="mt-0.5 text-[11px] opacity-80">{time}</div>
    </div>
  );
}

export function EventCard({ event, href }: { event: ReturnType<typeof toEventDto>; href?: string }) {
  const tone = typeTone[event.type] ?? "bg-surface-2 text-ink";
  return (
    <Link href={href ?? `/e/${event.slug}`} className="flex gap-3 rounded-[var(--radius-card)] border border-bone-2 bg-surface p-3 transition hover:border-smoke">
      <DateBlock d={event.startsAt} tone={tone} />
      <div className="min-w-0 flex-1 py-0.5">
        <div className="mb-1 flex flex-wrap items-center gap-1.5 text-[11px] font-semibold">
          <span className={`rounded-md px-1.5 py-0.5 ${tone}`}>{typeLabel[event.type] ?? event.type}</span>
          {event.status !== "published" ? <span className="rounded-md bg-surface-2 px-1.5 py-0.5 text-smoke">{m.events.status[event.status]}</span> : null}
          {event.distanceM ? <span className="rounded-md bg-surface-2 px-1.5 py-0.5 text-smoke">{fmtKm(event.distanceM)}</span> : null}
        </div>
        <h3 className="truncate text-lg font-bold leading-tight">{event.title}</h3>
        <p className="mt-0.5 truncate text-sm text-smoke">
          {event.locationName} · {event.province}
        </p>
      </div>
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" className="self-center text-smoke" aria-hidden="true">
        <path d="M9 5l7 7-7 7" />
      </svg>
    </Link>
  );
}
