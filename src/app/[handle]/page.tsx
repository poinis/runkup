import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { FollowButton, ShareButton } from "@/components/social-buttons";
import { followCounts, isFollowing, kudosFor } from "@/services/social";
import { ActivityCard, WeekStrip } from "@/components/activity-card";
import { BibCard } from "@/components/bib-card";
import { RecordList, StatsRow } from "@/components/record-list";
import { getMessages } from "@/i18n";
import { fmtKm2 } from "@/lib/format";
import { activityTotals, listActivities, toActivityDto, weekStats } from "@/services/activities";
import { computeStats, listRecords, toRecordDto } from "@/services/records";
import { getRunnerByHandle } from "@/services/runners";
import { currentRunner } from "@/services/sessions";
import { fileUrl } from "@/lib/uploads";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ handle: string }> }): Promise<Metadata> {
  const { handle } = await params;
  let h = handle;
  try {
    h = decodeURIComponent(handle);
  } catch {}
  const runner = h.startsWith("@") ? await getRunnerByHandle(h.slice(1)) : undefined;
  if (!runner || runner.profileHidden) return { title: "RunKup" };
  const title = `${runner.nickname} (@${runner.handle}) · ${runner.runnerId}`;
  return { title, description: `โปรไฟล์นักวิ่ง ${runner.nickname} บน RunKup`, openGraph: { title, description: `Runner ID ${runner.runnerId} · ${runner.province}`, type: "profile" } };
}

// โปรไฟล์สาธารณะ /@handle: การ์ด BIB + สัปดาห์นี้ + แท็บ ซ้อม (เขียว) / แข่ง (ส้ม)
export default async function PublicProfilePage({ params, searchParams }: { params: Promise<{ handle: string }>; searchParams: Promise<{ tab?: string }> }) {
  const { handle } = await params;
  const { tab } = await searchParams;
  // Next ส่ง "@" มาเป็น %40 ในบางกรณี → ถอดแบบปลอดภัย; รับเฉพาะ /@handle
  let decoded = handle;
  try {
    decoded = decodeURIComponent(handle);
  } catch {
    notFound();
  }
  if (!decoded.startsWith("@")) notFound();
  const runner = await getRunnerByHandle(decoded.slice(1));
  if (!runner) notFound();
  const m = getMessages();
  const viewer = await currentRunner();
  const isOwner = viewer?.id === runner.id;

  if (runner.profileHidden && !isOwner) {
    return (
      <main className="mx-auto max-w-md px-4 py-10">
        <div className="bib-card px-6 pt-7 pb-6 text-center">
          <span className="bib-hole" />
          <h1 className="font-display text-2xl font-bold">{runner.nickname}</h1>
          <div className="text-sm text-smoke">@{runner.handle}</div>
          <p className="mt-4 text-sm text-smoke">{m.records.hiddenProfile}</p>
        </div>
      </main>
    );
  }

  const race = tab === "race";
  const [records, acts, week, totals, counts, following] = await Promise.all([
    listRecords(runner.id),
    listActivities(runner.id, { publicOnly: !isOwner, limit: 30 }),
    weekStats(runner.id, !isOwner),
    activityTotals(runner.id, !isOwner),
    followCounts(runner.id),
    isFollowing(viewer?.id, runner.id),
  ]);
  const social = await kudosFor(acts.map((a) => a.id), viewer?.id);
  const stats = computeStats(records);
  const base = `/@${runner.handle}`;

  return (
    <main className="mx-auto max-w-2xl px-4 py-8">
      <h1 className="sr-only">
        {runner.nickname} @{runner.handle}
      </h1>
      <div className="mx-auto max-w-md">
        <BibCard runnerId={runner.runnerId} nickname={runner.nickname} handle={runner.handle} line={runner.province} size="lg" avatarUrl={runner.avatarPath ? fileUrl(runner.avatarPath) : null} />
      </div>

      {/* ติดตาม / ผู้ติดตาม / แชร์ */}
      <div className="mx-auto mt-4 flex max-w-md items-center justify-between gap-3">
        <div className="flex gap-5 text-sm">
          <div>
            <span className="font-display text-xl font-bold tabular-nums">{counts.followers}</span> <span className="text-smoke">{m.social.followers}</span>
          </div>
          <div>
            <span className="font-display text-xl font-bold tabular-nums">{counts.following}</span> <span className="text-smoke">{m.social.followingCount}</span>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <ShareButton url={`/@${runner.handle}`} title={`${runner.nickname} · ${runner.runnerId}`} text={`โปรไฟล์นักวิ่ง ${runner.nickname} บน RunKup`} compact />
          {isOwner ? (
            <Link href="/me" className="inline-flex h-8 items-center rounded-full border border-bone-2 bg-surface px-3 text-xs font-semibold">
              {m.me.edit}
            </Link>
          ) : (
            <FollowButton handle={runner.handle} initial={following} loggedIn={Boolean(viewer)} size="sm" />
          )}
        </div>
      </div>

      <div className="mt-6">
        <WeekStrip week={week} />
      </div>

      {/* PB จากงานแข่งเท่านั้น */}
      <div className="mt-6">
        <div className="mb-2 flex items-baseline justify-between">
          <h2 className="text-lg font-bold">{m.records.pb}</h2>
          <span className="text-xs font-semibold text-bib-ink">✓ {m.records.verified}</span>
        </div>
        <StatsRow stats={stats} />
      </div>

      {/* แท็บ */}
      <div className="mt-6 flex rounded-xl bg-surface-2 p-1 text-sm font-semibold">
        <Link href={base} className={`flex-1 rounded-lg py-2 text-center ${!race ? "bg-surface text-ink shadow-sm" : "text-smoke"}`}>
          {m.activities.tabTraining} · {totals.count}
        </Link>
        <Link href={`${base}?tab=race`} className={`flex-1 rounded-lg py-2 text-center ${race ? "bg-surface text-ink shadow-sm" : "text-smoke"}`}>
          {m.activities.tabRace} · {records.length}
        </Link>
      </div>

      {race ? (
        <div className="mt-4">
          <RecordList records={records.map(toRecordDto)} empty={m.records.emptyPublic} />
        </div>
      ) : (
        <div className="mt-4 space-y-3">
          <div className="text-xs text-smoke">
            {m.activities.total} {fmtKm2(totals.totalM)} {m.activities.km} · {totals.count} {m.activities.times}
          </div>
          {acts.length === 0 ? (
            <p className="rounded-[var(--radius-card)] border border-dashed border-ink/30 p-6 text-center text-sm text-smoke">{m.activities.emptyPublic}</p>
          ) : (
            acts.map((a) => <ActivityCard key={a.id} a={toActivityDto(a)} coordinates={a.coordinates} social={social.get(a.id)} loggedIn={Boolean(viewer)} />)
          )}
        </div>
      )}
    </main>
  );
}
