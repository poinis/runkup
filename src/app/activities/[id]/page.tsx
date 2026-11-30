import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { KudosButton, ShareButton } from "@/components/social-buttons";
import { kudosFor, kudosRunners, listComments } from "@/services/social";
import { Comments } from "@/components/comments";
import { Stat } from "@/components/activity-card";
import { RouteMap } from "@/components/route-map";
import { getMessages } from "@/i18n";
import { fmtDateTime, fmtDuration, fmtKm2, fmtPace } from "@/lib/format";
import { fileUrl } from "@/lib/uploads";
import { canViewActivity, getActivity, toActivityDto } from "@/services/activities";
import { getRunnerById } from "@/services/runners";
import { currentRunner } from "@/services/sessions";
import { ActivityActions } from "./activity-actions";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  const a = await getActivity(Number(id));
  if (!a || a.visibility !== "public") return { title: "RunKup" };
  const owner = await getRunnerById(a.runnerId);
  if (!owner || owner.profileHidden) return { title: "RunKup" };
  const pace = a.distanceM > 0 ? Math.round(a.movingTimeSec / (a.distanceM / 1000)) : 0;
  const desc = `${fmtKm2(a.distanceM)} กม. · เพซ ${fmtPace(pace)} /กม. · ${fmtDuration(a.movingTimeSec)} — ${owner.nickname} บน RunKup`;
  return { title: a.title, description: desc, openGraph: { title: a.title, description: desc, type: "article" }, twitter: { card: "summary_large_image", title: a.title, description: desc } };
}

// รายละเอียดการซ้อม: แผนที่ → ตัวเลขหลัก → เพซต่อกิโล → รูป/บันทึก
export default async function ActivityPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ new?: string }> }) {
  const { id } = await params;
  const { new: isNew } = await searchParams;
  const a = await getActivity(Number(id));
  if (!a) notFound();
  const [viewer, owner] = await Promise.all([currentRunner(), getRunnerById(a.runnerId)]);
  if (!owner || !canViewActivity(a, viewer?.id ?? null, owner.profileHidden)) notFound();
  const m = getMessages();
  const dto = toActivityDto(a, { withTrack: true });
  const isOwner = viewer?.id === a.runnerId;
  const [social, clappers, comments] = await Promise.all([kudosFor([a.id], viewer?.id).then((x) => x.get(a.id)!), kudosRunners(a.id), listComments(a.id)]);
  const fastest = Math.min(...a.splits.map((s) => (s.partialM ? (s.sec / s.partialM) * 1000 : s.sec)), Infinity);
  const bestSplit = a.splits.filter((s) => !s.partialM).reduce((b, s) => (b === null || s.sec < b ? s.sec : b), null as number | null);

  return (
    <main className="mx-auto max-w-2xl px-4 pb-16">
      {a.coordinates.length > 1 ? (
        <div className="-mx-4 md:mx-0 md:mt-4">
          <RouteMap coordinates={a.coordinates} color="#8cf53b" markers={false} className="h-72 rounded-none border-0 md:h-80 md:rounded-[var(--radius-card)] md:border" />
        </div>
      ) : null}

      <div className="mt-5 flex items-center gap-3">
        <Link href={`/@${owner.handle}`} className="shrink-0" aria-label={owner.nickname}>
          {owner.avatarPath ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={fileUrl(owner.avatarPath)} alt="" className="h-11 w-11 rounded-full border-2 border-bib object-cover" />
          ) : (
            <span className="flex h-11 w-11 items-center justify-center rounded-full bg-bib font-display font-bold text-navy">{owner.nickname.slice(0, 1)}</span>
          )}
        </Link>
        <div className="min-w-0">
          <h1 className="truncate text-2xl font-bold leading-tight">{a.title}</h1>
          <div className="text-xs text-smoke">
            <Link href={`/@${owner.handle}`} className="inline-flex min-h-6 min-w-6 items-center font-semibold text-ink">
              {owner.nickname}
            </Link>{" "}
            @{owner.handle} · {fmtDateTime(a.startedAt)}
            {a.source === "manual" ? ` · ${m.activities.manualTag}` : a.device ? ` · ${a.device}` : ""}
          </div>
        </div>
      </div>

      <div className="mt-5 grid grid-cols-3 gap-2">
        <div className="rounded-[var(--radius-card)] border border-lime-ink/30 bg-lime-soft px-3 py-3">
          <Stat label={m.activities.distance} value={fmtKm2(a.distanceM)} unit={m.activities.km} accent />
        </div>
        <div className="rounded-[var(--radius-card)] border border-bone-2 bg-surface px-3 py-3">
          <Stat label={m.activities.pace} value={fmtPace(dto.paceSecPerKm)} unit={m.activities.perKm} />
        </div>
        <div className="rounded-[var(--radius-card)] border border-bone-2 bg-surface px-3 py-3">
          <Stat label={m.activities.time} value={fmtDuration(a.movingTimeSec)} />
        </div>
      </div>
      <div className="mt-2 grid grid-cols-4 gap-2">
        <Small label={m.activities.elevation} value={a.elevationGainM != null ? `${a.elevationGainM} ม.` : "-"} />
        <Small label={m.activities.avgHr} value={a.avgHr != null ? String(a.avgHr) : "-"} />
        <Small label={m.activities.calories} value={a.calories != null ? String(a.calories) : "-"} />
        <Small label={m.activities.elapsed} value={fmtDuration(a.elapsedTimeSec)} />
      </div>

      {a.splits.length ? (
        <section className="mt-6">
          <h2 className="text-lg font-bold">{m.activities.splits}</h2>
          <ol className="mt-2 space-y-1.5 rounded-[var(--radius-card)] border border-bone-2 bg-surface px-4 py-3">
            {a.splits.map((s) => {
              const perKm = s.partialM ? (s.sec / s.partialM) * 1000 : s.sec;
              const best = !s.partialM && s.sec === bestSplit;
              return (
                <li key={s.km} className="grid grid-cols-[28px_1fr_56px] items-center gap-2 text-sm">
                  <span className="text-smoke tabular-nums">{s.partialM ? `${(s.partialM / 1000).toFixed(2)}` : s.km}</span>
                  <div className="h-3 rounded-md bg-bone-2">
                    <div className={`h-full rounded-md ${best ? "bg-bib" : "bg-lime"}`} style={{ width: `${Math.max(8, Math.min(100, (fastest / perKm) * 100))}%` }} />
                  </div>
                  <span className={`text-right font-display font-semibold tabular-nums ${best ? "text-bib-ink" : ""}`}>{fmtPace(perKm)}</span>
                </li>
              );
            })}
          </ol>
        </section>
      ) : null}

      {a.photoPaths.length ? (
        <div className="mt-6 grid grid-cols-3 gap-2">
          {a.photoPaths.map((p) => (
            // eslint-disable-next-line @next/next/no-img-element
            <img key={p} src={fileUrl(p)} alt="" className="aspect-square w-full rounded-xl object-cover" />
          ))}
        </div>
      ) : null}
      {a.note ? <p className="mt-4 whitespace-pre-line text-[15px] leading-relaxed text-ink-2">{a.note}</p> : null}

      {/* ปรบมือ / แชร์ */}
      <div className="mt-6 flex items-center justify-between gap-3 border-t border-bone-2 pt-4">
        <div className="flex items-center gap-2">
          <div className="flex">
            {clappers.slice(0, 5).map((r, i) => (
              <Link key={r.id} href={`/@${r.handle}`} className={`${i ? "-ml-2" : ""} block`} title={r.nickname}>
                {r.avatarUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={r.avatarUrl} alt="" className="h-7 w-7 rounded-full border-2 border-bone object-cover" />
                ) : (
                  <span className="flex h-7 w-7 items-center justify-center rounded-full border-2 border-bone bg-bib font-display text-xs font-bold text-navy">{r.nickname.slice(0, 1)}</span>
                )}
              </Link>
            ))}
          </div>
          {social.kudosCount ? <span className="text-xs text-smoke">{m.social.kudosBy} {social.kudosCount} คน</span> : null}
        </div>
        <div className="flex items-center gap-2">
          {a.visibility === "public" ? <ShareButton url={`/activities/${a.id}`} title={a.title} text={`${a.title} · ${fmtKm2(a.distanceM)} กม. · เพซ ${fmtPace(dto.paceSecPerKm)} /กม. — RunKup`} /> : null}
          <KudosButton activityId={a.id} count={social.kudosCount} mine={social.hasKudoed} loggedIn={Boolean(viewer)} />
        </div>
      </div>

      <Comments
        activityId={a.id}
        viewerId={viewer?.id ?? null}
        isOwner={isOwner}
        initial={comments.map((c) => ({ id: c.id, body: c.body, createdAt: c.createdAt.toISOString(), runner: { id: c.runner.id, handle: c.runner.handle, nickname: c.runner.nickname, avatarUrl: c.runner.avatarUrl } }))}
      />

      {isOwner ? (
        <ActivityActions
          id={a.id}
          title={a.title}
          note={a.note ?? ""}
          visibility={a.visibility as "public" | "private"}
          photoUrls={dto.photoUrls}
          openEditor={isNew === "1"}
        />
      ) : null}
    </main>
  );
}

function Small({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border border-bone-2 bg-surface px-3 py-2">
      <div className="text-[11px] text-smoke">{label}</div>
      <div className="font-display font-semibold tabular-nums">{value}</div>
    </div>
  );
}
