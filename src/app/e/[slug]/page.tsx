import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ShareButton } from "@/components/social-buttons";
import { PosterSketch } from "@/components/track-svg";
import { RouteMap } from "@/components/route-map";
import { getMessages } from "@/i18n";
import { fmtDate, fmtDateTime, fmtKm } from "@/lib/format";
import { canView, getEventByIdOrSlug, getOrganizer, isRegistrationOpen, roleOf } from "@/services/events";
import { listAddons, toAddonDto } from "@/services/race";
import { distanceAvailability, missingPrivateFields } from "@/services/race-registration";
import { checkinWindow } from "@/services/records";
import { activeRegistration, countParticipants } from "@/services/registrations";
import { getRoute } from "@/services/routes";
import { acceptingVolunteers } from "@/services/ops-volunteer";
import { getPrivate } from "@/services/runners";
import { currentRunner } from "@/services/sessions";
import { shirtsSummary } from "@/services/shirts";
import { JoinButton } from "./join-button";
import { RaceRegisterForm } from "./race-register-form";
import { SelfCheckin } from "./self-checkin";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const event = await getEventByIdOrSlug(slug);
  if (!event || event.status !== "published") return { title: "RunKup" };
  const desc = `${fmtDateTime(event.startsAt)} · ${event.locationName}, ${event.province}`;
  return { title: event.title, description: desc, openGraph: { title: event.title, description: desc, type: "website" } };
}

// สีโปสเตอร์ตามประเภทงาน: แข่ง = ส้ม, นัดวิ่ง = เขียวมะนาว, Virtual = ฟ้า (ตาม mockup)
const POSTER: Record<string, { bg: string; fg: string; chip: string }> = {
  race: { bg: "bg-bib", fg: "text-navy", chip: "bg-navy text-lime" },
  meetup: { bg: "bg-lime", fg: "text-navy", chip: "bg-navy text-lime" },
  virtual: { bg: "bg-sky", fg: "text-[#f3f2ec]", chip: "bg-navy text-lime" },
};

function fmtTime(d: Date): string {
  return new Intl.DateTimeFormat("th-TH", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Bangkok" }).format(d);
}
function fmtDayLong(d: Date): string {
  return new Intl.DateTimeFormat("th-TH", { weekday: "short", day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Bangkok" }).format(d);
}

// หน้างานสาธารณะ /e/<slug>: โปสเตอร์ → ข้อมูลเร็ว → เลือกระยะ/สมัคร → เส้นทาง → รายละเอียด
export default async function EventPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const event = await getEventByIdOrSlug(slug);
  if (!event) notFound();
  const viewer = await currentRunner();
  const role = await roleOf(event.id, viewer?.id);
  if (!canView(event, role)) notFound();
  const m = getMessages();
  const [organizer, participantCount, mine, route] = await Promise.all([
    getOrganizer(event.id),
    countParticipants(event.id),
    viewer ? activeRegistration(event.id, viewer.id) : undefined,
    getRoute(event.id),
  ]);
  const distances = event.type === "race" ? await distanceAvailability(event.id) : [];
  const addons = event.type === "race" ? await listAddons(event.id) : [];
  const missingPrivate = event.type === "race" && viewer ? await missingPrivateFields(event, viewer.id) : [];
  const shirts = event.type === "race" ? await shirtsSummary(event) : null;
  const defaultShirtSize = event.type === "race" && viewer ? ((await getPrivate(viewer.id))?.defaultShirtSize ?? null) : null;
  const now = new Date();
  const open = isRegistrationOpen(event);
  const closedReason = event.status !== "published" || now >= event.registrationClosesAt ? "closed" : now < event.registrationOpensAt ? "not_open" : null;
  const typeLabel: Record<string, string> = { race: m.events.typeRace, meetup: m.events.typeMeetup, virtual: m.events.typeVirtual };
  const poster = POSTER[event.type] ?? POSTER.meetup;
  const mapUrl = event.lat != null && event.lng != null ? `https://www.google.com/maps?q=${event.lat},${event.lng}` : null;
  const seatsLeft = distances.length ? distances.reduce((s, d) => s + Math.max(0, d.left), 0) : null;
  const totalM = route ? route.distanceM * route.laps : event.distanceM;

  const statusChip =
    event.status !== "published"
      ? m.events.status[event.status]
      : open
        ? `เปิดรับสมัคร${seatsLeft != null ? ` · เหลือ ${seatsLeft.toLocaleString("th-TH")} ที่` : ""}`
        : closedReason === "not_open"
          ? m.events.registrationNotOpen
          : m.events.registrationClosed;

  return (
    <main className="mx-auto max-w-2xl pb-32">
      {/* โปสเตอร์ */}
      <section className={`relative overflow-hidden ${poster.bg} ${poster.fg} md:mt-4 md:rounded-[28px]`}>
        <PosterSketch coordinates={route?.coordinates} />
        <div className="absolute inset-0 bg-gradient-to-b from-navy/35 via-navy/10 to-navy/90" />
        {/* แถบเข้มใต้ชื่องาน ให้ตัวหนังสือขาวอ่านได้บนโปสเตอร์ทุกสี (WCAG 1.4.3) */}
        <div className="absolute inset-x-0 bottom-0 h-2/3 bg-gradient-to-t from-navy/85 via-navy/55 to-transparent" />
        <div className="relative flex min-h-[300px] flex-col justify-between px-4 pt-4 pb-5 md:min-h-[340px] md:px-8">
          <div className="flex items-center justify-between">
            <Link href="/events" aria-label="กลับไปรายการงานวิ่ง" className="flex h-10 w-10 items-center justify-center rounded-full bg-navy/70 text-[#f3f2ec]">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true">
                <path d="M15 5l-7 7 7 7" />
              </svg>
            </Link>
            <div className="flex items-center gap-2">
              <span className="rounded-full bg-navy/70 px-3 py-1 text-xs font-semibold text-[#f3f2ec]">{typeLabel[event.type]}</span>
              <ShareButton url={`/e/${event.slug}`} title={event.title} text={`${event.title} · ${fmtDate(event.startsAt)} · ${event.locationName} — สมัครบน RunKup`} compact />
            </div>
          </div>
          <div className="text-[#f3f2ec] [text-shadow:0_1px_10px_rgba(10,17,48,0.6)]">
            <span className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-semibold ${poster.chip}`}>{statusChip}</span>
            <h1 className="mt-2 text-[2.4rem] font-bold leading-[1] tracking-tight md:text-5xl">{event.title}</h1>
            <p className="mt-2 text-sm font-medium">
              {fmtDayLong(event.startsAt)} · {fmtTime(event.startsAt)} · {event.locationName}, {event.province}
            </p>
          </div>
        </div>
      </section>

      <div className="px-4">
        {/* ข้อมูลเร็ว */}
        <div className="mt-4 grid grid-cols-3 gap-2">
          <Fact label={m.events.organizer}>
            {organizer ? (
              <Link href={`/@${organizer.handle}`} className="inline-block min-h-6 min-w-6 truncate font-semibold">
                {event.orgName || organizer.nickname}
              </Link>
            ) : (
              "-"
            )}
          </Fact>
          <Fact label="สมัครแล้ว">
            <span className="font-display text-xl font-bold tabular-nums">{participantCount.toLocaleString("th-TH")}</span>
          </Fact>
          <Fact label={m.events.registrationClosesAt}>
            <span className="font-semibold">{fmtDate(event.registrationClosesAt)}</span>
          </Fact>
        </div>

        {/* เส้นทาง / สถานที่ */}
        {route || mapUrl ? (
          <section className="mt-6">
            <div className="mb-2 flex items-baseline justify-between">
              <h2 className="text-lg font-bold">{route ? `เส้นทาง ${fmtKm(totalM)}` : m.events.locationName}</h2>
              {mapUrl ? (
                <a href={mapUrl} target="_blank" rel="noreferrer" className="inline-block py-1.5 text-xs font-semibold text-lime-ink">
                  {m.events.viewMap}
                </a>
              ) : null}
            </div>
            <div className="overflow-hidden rounded-[var(--radius-card)] border border-bone-2 bg-surface">
              <RouteMap
                coordinates={route?.coordinates ?? []}
                pin={event.lat != null && event.lng != null ? { lat: event.lat, lng: event.lng } : null}
                color="#ff6a13"
                markers={false}
                className="h-56 rounded-none border-0"
              />
              {route ? (
                <div className="grid grid-cols-3 px-4 py-3">
                  <Small label="ต่อรอบ" value={fmtKm(route.distanceM)} />
                  <Small label="จำนวนรอบ" value={`${route.laps} ${m.route.lapsShort}`} />
                  <Small label="รวม" value={fmtKm(totalM)} />
                </div>
              ) : null}
            </div>
          </section>
        ) : null}

        {/* รายละเอียด */}
        {event.description ? (
          <section className="mt-6">
            <h2 className="mb-2 text-lg font-bold">รายละเอียด</h2>
            <p className="whitespace-pre-wrap leading-relaxed text-ink-2">{event.description}</p>
          </section>
        ) : null}
        {event.type === "virtual" && event.virtualTargetM ? (
          <p className="mt-4 rounded-xl bg-surface-2 px-3 py-2 text-sm">
            {m.virtual.target} {(event.virtualTargetM / 1000).toFixed(event.virtualTargetM % 1000 ? 1 : 0)} กม.{event.virtualCumulative ? ` (${m.virtual.cumulative})` : ""}
            {event.endsAt ? ` · ${m.virtual.until} ${fmtDateTime(event.endsAt)}` : ""}
          </p>
        ) : null}

        {/* สมัคร / เข้าร่วม */}
        {event.type === "virtual" && mine ? (
          <Link href={`/registrations/${mine.id}`} className="mt-6 block rounded-full bg-track px-5 py-3 text-center font-semibold text-primary-fg">
            {m.virtual.title}
          </Link>
        ) : null}
        {event.type === "race" ? (
          mine ? (
            <Link href={`/registrations/${mine.id}`} className="mt-6 block rounded-[var(--radius-card)] border border-lime-ink/40 bg-lime-soft px-5 py-4 text-center font-semibold text-lime-ink">
              ✓ {m.events.regStatus[mine.status]} · {m.reg.viewStatus}
            </Link>
          ) : (
            <RaceRegisterForm
              eventId={event.id}
              distances={distances.map((d) => ({ id: d.id, label: d.label, distanceM: d.distanceM, price: d.price, quota: d.quota, left: d.left }))}
              addons={addons.map(toAddonDto)}
              loggedIn={Boolean(viewer)}
              registrationOpen={open}
              missingPrivate={missingPrivate}
              shirts={{ mode: shirts!.mode, sizes: shirts!.sizes.map((x) => ({ label: x.label, left: x.left })) }}
              defaultShirtSize={defaultShirtSize}
            />
          )
        ) : (
          <JoinButton
            eventId={event.id}
            loggedIn={Boolean(viewer)}
            registrationOpen={open}
            closedReason={closedReason}
            myRegistrationId={mine?.id ?? null}
            participantCount={participantCount}
          />
        )}
        {mine && mine.status === "confirmed" && (() => {
          const { from, to } = checkinWindow(event);
          return now >= from && now <= to ? <SelfCheckin eventId={event.id} checkedIn={Boolean(mine.checkedInAt)} /> : null;
        })()}

        {/* รับสมัครอาสาสมัคร (ห้องควบคุมวันงาน) */}
        {acceptingVolunteers(event) ? (
          <Link href={`/e/${event.slug}/volunteer`} className="mt-6 flex items-center gap-3 rounded-[var(--radius-card)] border border-bone-2 bg-surface px-4 py-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-sky text-lg text-white" aria-hidden="true">
              🙌
            </span>
            <span className="min-w-0 flex-1">
              <span className="block font-semibold">รับสมัครอาสาสมัคร</span>
              <span className="block text-sm text-smoke">ช่วยงานจุดน้ำ จุดบริการ และอื่นๆ ในวันงาน{event.opsVolunteerPay ? ` · ค่าตอบแทน ${event.opsVolunteerPay.toLocaleString("th-TH")} บาท` : ""}</span>
            </span>
            <span aria-hidden="true" className="text-smoke">›</span>
          </Link>
        ) : null}

        {/* เครื่องมือผู้จัด/ทีมงาน */}
        {role || viewer?.isAdmin ? (
          <div className="mt-8 flex flex-wrap gap-2">
            {role === "organizer" ? <Tool href={`/events/${event.id}/edit`}>{m.events.edit}</Tool> : null}
            <Tool href={`/events/${event.id}/participants`}>{m.events.participantList}</Tool>
            {event.type === "virtual" ? <Tool href={`/events/${event.id}/submissions`}>{m.virtual.reviewTitle}</Tool> : null}
            {event.type === "race" ? (
              <>
                <Tool href={`/events/${event.id}/registrations`}>{m.review.title}</Tool>
                <Tool href={`/events/${event.id}/checkin`}>{m.staff.checkinPage}</Tool>
              </>
            ) : null}
          </div>
        ) : null}
      </div>
    </main>
  );
}

function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0 rounded-[var(--radius-card)] border border-bone-2 bg-surface px-3 py-2.5">
      <div className="text-[11px] text-smoke">{label}</div>
      <div className="mt-0.5 truncate text-sm">{children}</div>
    </div>
  );
}

function Small({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <div className="text-[11px] text-smoke">{label}</div>
      <div className="font-display font-semibold tabular-nums">{value}</div>
    </div>
  );
}

function Tool({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Link href={href} className="rounded-full border border-bone-2 bg-surface px-4 py-2 text-sm font-semibold hover:border-smoke">
      {children}
    </Link>
  );
}
