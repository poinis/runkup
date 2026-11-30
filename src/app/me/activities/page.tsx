import Link from "next/link";
import { redirect } from "next/navigation";
import { ActivityCard, WeekStrip } from "@/components/activity-card";
import { getMessages } from "@/i18n";
import { fmtKm2 } from "@/lib/format";
import { activityTotals, listActivities, toActivityDto, weekStats } from "@/services/activities";
import { currentRunner } from "@/services/sessions";
import { kudosFor } from "@/services/social";
import { stravaLinkOf } from "@/services/strava";
import { stravaConfigured } from "@/lib/strava";
import { StravaSection } from "./strava-section";

export const dynamic = "force-dynamic";

// การซ้อมของฉัน: สัปดาห์นี้ + รายการ
export default async function MyActivitiesPage() {
  const runner = await currentRunner();
  if (!runner) redirect("/login");
  const m = getMessages();
  const [rows, week, totals] = await Promise.all([listActivities(runner.id, { limit: 100 }), weekStats(runner.id, false), activityTotals(runner.id, false)]);
  const [social, strava] = await Promise.all([kudosFor(rows.map((a) => a.id), runner.id), stravaLinkOf(runner.id)]);
  return (
    <main className="mx-auto max-w-2xl px-4 py-6">
      <div className="mb-5 flex items-end justify-between">
        <div>
          <h1 className="text-4xl font-bold leading-none">{m.activities.my}</h1>
          <div className="mt-1 text-sm text-smoke">
            {m.activities.total} {fmtKm2(totals.totalM)} {m.activities.km} · {totals.count} {m.activities.times}
          </div>
        </div>
        <Link href="/me/activities/new" className="rounded-full bg-lime px-4 py-2 text-sm font-semibold text-navy">
          + {m.activities.add}
        </Link>
      </div>
      <WeekStrip week={week} />
      <div className="mt-3">
        <StravaSection linked={Boolean(strava)} lastSyncAt={strava?.lastSyncAt ?? null} configured={stravaConfigured()} />
      </div>
      <Link href="/me/activities/import" className="mt-2 flex min-h-11 items-center justify-between rounded-[var(--radius-card)] border border-bone-2 bg-surface px-4 py-2.5 text-sm">
        <span>
          <span className="font-semibold">นำเข้าประวัติทั้งหมดจาก Strava</span>
          <span className="block text-xs text-smoke">ใช้ไฟล์ zip ที่ขอจาก Strava ได้ฟรี</span>
        </span>
        <span aria-hidden="true" className="text-smoke">
          ›
        </span>
      </Link>
      <div className="mt-5 space-y-3">
        <h2 className="sr-only">{m.activities.my}</h2>
        {rows.length === 0 ? (
          <p className="rounded-[var(--radius-card)] border border-dashed border-ink/30 p-6 text-center text-sm text-smoke">{m.activities.empty}</p>
        ) : (
          rows.map((a) => <ActivityCard key={a.id} a={toActivityDto(a)} coordinates={a.coordinates} social={social.get(a.id)} loggedIn />)
        )}
      </div>
    </main>
  );
}
