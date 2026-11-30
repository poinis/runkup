import Link from "next/link";
import { getMessages } from "@/i18n";
import { fmtDateTime, fmtDuration, fmtKm2, fmtPace } from "@/lib/format";
import type { toActivityDto } from "@/services/activities";
import type { RunnerLite, SocialInfo } from "@/services/social";
import { KudosButton, ShareButton } from "./social-buttons";
import { TrackSvg } from "./track-svg";

const m = getMessages();

export type ActivityDto = ReturnType<typeof toActivityDto>;

// การ์ดการซ้อม: (หัวนักวิ่ง) → ชื่อ → เส้นทาง → ระยะ/เพซ/เวลา → ปรบมือ/แชร์ (แบบ Strava)
export function ActivityCard({
  a,
  coordinates,
  runner,
  social,
  loggedIn = false,
}: {
  a: ActivityDto;
  coordinates?: [number, number][];
  runner?: RunnerLite;
  social?: SocialInfo;
  loggedIn?: boolean;
}) {
  const href = `/activities/${a.id}`;
  return (
    <article className="overflow-hidden rounded-[var(--radius-card)] border border-bone-2 bg-surface">
      {runner ? (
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
          <span className="rounded-md bg-lime-soft px-2 py-0.5 text-[11px] font-semibold text-lime-ink">{m.activities.tabTraining}</span>
        </div>
      ) : null}
      <Link href={href} className="block">
        <div className="flex items-start justify-between gap-3 px-4 pt-3 pb-3">
          <div className="min-w-0">
            <h3 className="truncate text-lg font-bold leading-tight">{a.title}</h3>
            <div className="mt-0.5 text-xs text-smoke">
              {fmtDateTime(a.startedAt)} · {a.source === "manual" ? m.activities.manualTag : a.source === "strava" ? `${m.strava.fromStrava}${a.device && a.device !== "Strava" ? ` · ${a.device}` : ""}` : `${m.activities.device}${a.device ? ` ${a.device}` : ""}`}
            </div>
          </div>
          {a.visibility === "private" ? <span className="shrink-0 rounded-md bg-surface-2 px-2 py-0.5 text-[11px] font-semibold text-smoke">{m.activities.private}</span> : null}
        </div>
        {coordinates && coordinates.length > 1 ? <TrackSvg coordinates={coordinates} /> : null}
        <div className="grid grid-cols-3 px-4 py-3">
          <Stat label={m.activities.distance} value={fmtKm2(a.distanceM)} unit={m.activities.km} />
          <Stat label={m.activities.pace} value={fmtPace(a.paceSecPerKm)} unit={m.activities.perKm} />
          <Stat label={m.activities.time} value={fmtDuration(a.movingTimeSec)} />
        </div>
      </Link>
      {social ? (
        <div className="flex items-center gap-2 border-t border-bone-2 px-4 py-2.5">
          <KudosButton activityId={a.id} count={social.kudosCount} mine={social.hasKudoed} loggedIn={loggedIn} compact />
          <Link href={`${href}#comments`} className="inline-flex items-center gap-1.5 rounded-full border border-bone-2 bg-surface px-2.5 py-1 text-xs font-semibold text-ink hover:border-smoke">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinejoin="round" aria-hidden="true">
              <path d="M4 5h16v11H9l-5 4V5z" />
            </svg>
            {m.social.comments}
            <span className="tabular-nums">{social.commentCount}</span>
          </Link>
          {a.visibility === "public" ? <ShareButton url={href} title={a.title} text={`${a.title} · ${fmtKm2(a.distanceM)} กม. · เพซ ${fmtPace(a.paceSecPerKm)} /กม. — RunKup`} compact /> : null}
        </div>
      ) : null}
    </article>
  );
}

export function Stat({ label, value, unit, accent }: { label: string; value: string; unit?: string; accent?: boolean }) {
  return (
    <div>
      <div className="text-[11px] text-smoke">{label}</div>
      <div className={`font-display text-xl font-bold leading-tight tabular-nums ${accent ? "text-lime-ink" : ""}`}>
        {value}
        {unit ? <span className="ml-1 text-xs font-medium text-smoke">{unit}</span> : null}
      </div>
    </div>
  );
}

// แถบสัปดาห์: 7 แท่ง จ–อา + กม.รวม
export function WeekStrip({ week, title }: { week: { days: { date: string; distanceM: number }[]; totalM: number; count: number }; title?: string }) {
  const max = Math.max(1000, ...week.days.map((d) => d.distanceM));
  const names = ["จ", "อ", "พ", "พฤ", "ศ", "ส", "อา"];
  return (
    <div className="rounded-[var(--radius-card)] border border-bone-2 bg-surface px-4 py-3">
      <div className="flex items-baseline justify-between">
        <div className="text-sm text-smoke">{title ?? m.activities.thisWeek}</div>
        <div className="font-display text-2xl font-bold tabular-nums text-lime-ink">
          {fmtKm2(week.totalM)} <span className="text-xs font-medium text-smoke">{m.activities.km} · {week.count} {m.activities.times}</span>
        </div>
      </div>
      <div className="mt-2 grid h-14 grid-cols-7 items-end gap-2">
        {week.days.map((d, i) => (
          <div key={d.date} className="flex h-full flex-col items-center justify-end gap-1">
            <div
              className={`w-full rounded-md ${d.distanceM ? "bg-lime" : "bg-bone-2"}`}
              style={{ height: d.distanceM ? `${Math.max(12, (d.distanceM / max) * 100)}%` : "4px" }}
              title={`${fmtKm2(d.distanceM)} กม.`}
            />
            <span className="text-[10px] text-smoke">{names[i]}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
