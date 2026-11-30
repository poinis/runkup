import Link from "next/link";
import { ActivityCard, WeekStrip } from "@/components/activity-card";
import { EventCard } from "@/components/event-card";
import { InstallApp } from "@/components/pwa";
import { getMessages } from "@/i18n";
import { fmtDate, fmtDuration, fmtKm } from "@/lib/format";
import { toActivityDto, weekStats } from "@/services/activities";
import { listPublicEvents } from "@/services/events";
import { listMyRegistrations } from "@/services/registrations";
import type { RunnerRow } from "@/services/runners";
import { type FeedEntry, type RunnerLite, feedEntries, kudosFor } from "@/services/social";

// หน้าแรกเมื่อล็อกอิน (ตาม mockup "ฟีด"): สัปดาห์นี้ของคุณ → งานถัดไป → ฟีดคนที่ติดตาม
export async function Feed({ runner }: { runner: RunnerRow }) {
  const m = getMessages();
  const now = new Date();
  const [week, regs, items, upcoming] = await Promise.all([weekStats(runner.id, false), listMyRegistrations(runner.id), feedEntries(runner.id, { limit: 30 }), listPublicEvents({})]);
  const social = await kudosFor(
    items.flatMap((i) => (i.kind === "activity" ? [i.activity.id] : [])),
    runner.id,
  );
  const next = regs
    .filter((r) => r.event && new Date(r.event.startsAt) > now && ["confirmed", "pending_payment", "pending_review"].includes(r.status))
    .sort((a, b) => new Date(a.event!.startsAt).getTime() - new Date(b.event!.startsAt).getTime())[0];
  const days = next ? Math.max(0, Math.ceil((new Date(next.event!.startsAt).getTime() - now.getTime()) / 86400000)) : 0;

  return (
    <main className="mx-auto max-w-2xl px-4 py-5 pb-16">
      <h1 className="sr-only">{m.social.feed}</h1>
      <InstallApp />
      <Link href="/me/activities" className="block">
        <WeekStrip week={week} title={m.social.myWeek} />
      </Link>

      {next?.event ? (
        <div className="mt-3 flex items-center justify-between gap-3 rounded-[var(--radius-card)] bg-bib px-4 py-3.5 text-navy">
          <div className="min-w-0">
            <div className="text-xs font-semibold opacity-80">
              {m.social.nextRace} · {m.social.daysLeft.replace("{n}", String(days))}
            </div>
            <div className="truncate font-display text-lg font-bold leading-tight">
              {next.event.title}
              {next.distance ? ` · ${next.distance.label}` : ""}
            </div>
            <div className="truncate text-xs font-medium opacity-85">
              {fmtDate(next.event.startsAt)}
              {next.bibNumber ? ` · BIB ${next.bibNumber}` : ` · ${m.events.regStatus[next.status]}`}
            </div>
          </div>
          <Link href={`/registrations/${next.id}`} className="shrink-0 rounded-full bg-navy px-3.5 py-2 text-xs font-semibold text-[#f3f2ec]">
            {next.bibNumber ? "e-BIB" : m.reg.viewStatus}
          </Link>
        </div>
      ) : null}

      <div className="mt-6 mb-3 flex items-baseline justify-between">
        <h2 className="text-lg font-bold">{m.social.feedTitle}</h2>
        <Link href="/me/activities/new" className="rounded-full bg-lime px-3 py-1.5 text-xs font-semibold text-navy">
          + {m.activities.add}
        </Link>
      </div>
      {items.length === 0 ? (
        <div className="rounded-[var(--radius-card)] border border-dashed border-ink/30 p-6 text-center text-sm text-smoke">
          <p>{m.social.feedEmpty}</p>
          <Link href="/events" className="mt-3 inline-block font-semibold text-lime-ink underline">
            {m.nav.events}
          </Link>
        </div>
      ) : (
        <div className="space-y-3">
          {items.map((i) =>
            i.kind === "activity" ? (
              <ActivityCard key={`a${i.activity.id}`} a={toActivityDto(i.activity)} coordinates={i.activity.coordinates} runner={i.runner} social={social.get(i.activity.id)} loggedIn />
            ) : i.kind === "record" ? (
              <RecordCard key={`r${i.record.id}`} entry={i} />
            ) : (
              <MeetupJoinCard key={`m${i.event.id}-${i.runner.id}`} entry={i} />
            ),
          )}
        </div>
      )}

      {upcoming.length ? (
        <section className="mt-8">
          <div className="mb-3 flex items-baseline justify-between">
            <h2 className="text-lg font-bold">งานที่กำลังจะมาถึง</h2>
            <Link href="/events" className="inline-block py-1 text-sm font-semibold text-bib-ink">
              {m.activities.seeAll}
            </Link>
          </div>
          <div className="space-y-3">
            {upcoming.slice(0, 3).map((e) => (
              <EventCard key={e.id} event={e} />
            ))}
          </div>
        </section>
      ) : null}
    </main>
  );
}

function RunnerHead({ runner, tag, tagClass }: { runner: RunnerLite; tag: string; tagClass: string }) {
  return (
    <div className="flex items-center gap-2.5 px-4 pt-3">
      <Link href={`/@${runner.handle}`} className="shrink-0" aria-label={runner.nickname}>
        {runner.avatarUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={runner.avatarUrl} alt="" className="h-9 w-9 rounded-full object-cover" />
        ) : (
          <span className="flex h-9 w-9 items-center justify-center rounded-full bg-bib font-display font-bold text-navy">{runner.nickname.slice(0, 1)}</span>
        )}
      </Link>
      <div className="min-w-0 flex-1 text-sm">
        <Link href={`/@${runner.handle}`} className="inline-flex min-h-6 min-w-6 items-center font-semibold">
          {runner.nickname}
        </Link>{" "}
        <span className="text-smoke">@{runner.handle}</span>
      </div>
      <span className={`rounded-md px-2 py-0.5 text-[11px] font-semibold ${tagClass}`}>{tag}</span>
    </div>
  );
}

// การ์ดผลแข่ง (ข้อ 2 ใน mockup): ป้าย "แข่ง ✓" สีส้ม + ระยะ/เวลา/อันดับ
function RecordCard({ entry }: { entry: Extract<FeedEntry, { kind: "record" }> }) {
  const m = getMessages();
  const r = entry.record;
  const body = (
    <>
      <div className="px-4 pt-3 pb-1">
        <h3 className="truncate text-lg font-bold leading-tight">{r.eventTitle}</h3>
        <div className="mt-0.5 text-xs text-smoke">
          {fmtDate(r.date)}
          {entry.bibNumber ? ` · BIB ${entry.bibNumber}` : ""}
        </div>
      </div>
      <div className="grid grid-cols-3 px-4 py-3">
        <div>
          <div className="text-[11px] text-smoke">{m.activities.distance}</div>
          <div className="font-display text-xl font-bold leading-tight tabular-nums text-bib-ink">{fmtKm(r.distanceM)}</div>
        </div>
        <div>
          <div className="text-[11px] text-smoke">{m.social.finishTime}</div>
          <div className="font-display text-xl font-bold leading-tight tabular-nums">{r.finishTimeSec ? fmtDuration(r.finishTimeSec) : "-"}</div>
        </div>
        <div>
          <div className="text-[11px] text-smoke">{m.social.rank}</div>
          <div className="font-display text-xl font-bold leading-tight tabular-nums">{r.rank ?? "-"}</div>
        </div>
      </div>
    </>
  );
  return (
    <article data-testid="feed-record" className="overflow-hidden rounded-[var(--radius-card)] border border-bib/40 bg-surface">
      <RunnerHead runner={entry.runner} tag={m.social.raceDone} tagClass="bg-bib-soft text-bib-ink" />
      {entry.eventSlug ? (
        <Link href={`/e/${entry.eventSlug}`} className="block">
          {body}
        </Link>
      ) : (
        body
      )}
    </article>
  );
}

// การ์ดเพื่อนเข้าร่วมนัดวิ่ง (ข้อ 3): ชื่อ/วัน/จำนวนคน + ปุ่ม "เข้าร่วมด้วย"
function MeetupJoinCard({ entry }: { entry: Extract<FeedEntry, { kind: "meetup" }> }) {
  const m = getMessages();
  const e = entry.event;
  return (
    <article data-testid="feed-meetup" className="overflow-hidden rounded-[var(--radius-card)] border border-sky/40 bg-surface">
      <RunnerHead runner={entry.runner} tag={m.social.joinedMeetup} tagClass="bg-sky/15 text-sky-ink" />
      <div className="flex items-center justify-between gap-3 px-4 py-3">
        <Link href={`/e/${e.slug}`} className="min-w-0">
          <h3 className="truncate text-lg font-bold leading-tight">{e.title}</h3>
          <div className="mt-0.5 truncate text-xs text-smoke">
            {fmtDate(e.startsAt)} · {e.locationName || e.province}
            {e.distanceM ? ` · ${fmtKm(e.distanceM)}` : ""}
          </div>
          <div className="mt-1 text-xs font-semibold text-sky-ink">
            {entry.participantCount} {m.social.joiners}
          </div>
        </Link>
        <Link href={`/e/${e.slug}`} className="shrink-0 rounded-full bg-sky px-4 py-2 text-xs font-semibold text-white">
          {m.social.joinToo}
        </Link>
      </div>
    </article>
  );
}
