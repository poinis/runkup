import Link from "next/link";
import { InstallApp } from "@/components/pwa";
import { redirect } from "next/navigation";
import { WeekStrip } from "@/components/activity-card";
import { BibCard } from "@/components/bib-card";
import { PB_LABELS, fmtTime } from "@/components/record-list";
import { getMessages } from "@/i18n";
import { fmtKm2 } from "@/lib/format";
import { fileUrl } from "@/lib/uploads";
import { activityTotals, weekStats } from "@/services/activities";
import { googleIdentityOf, hasOtherLoginMethod } from "@/services/google-auth";
import { hasEmailIdentity, lineIdentityOf } from "@/services/line-auth";
import { computeStats, listRecords } from "@/services/records";
import { getPrivate, toPrivateDto, toRunnerDto } from "@/services/runners";
import { hasOpsRole } from "@/services/ops";
import { hasVolunteered } from "@/services/ops-volunteer";
import { myTeams } from "@/services/ops-teams";
import { currentRunner } from "@/services/sessions";
import { AvatarUpload } from "./avatar-upload";
import { GoogleSection } from "./google-section";
import { LineSection } from "./line-section";
import { ProfileForm } from "./profile-form";

export const dynamic = "force-dynamic";

// หน้าของฉัน: การ์ด BIB → ตัวเลขรวม → สัปดาห์นี้ → เมนู (รายการแถว) → LINE → โปรไฟล์ (ดูอย่างเดียวจนกว่าจะกดแก้ไข)
export default async function MePage() {
  const runner = await currentRunner();
  if (!runner) redirect("/login");
  const m = getMessages();
  const [priv, lineId, hasEmail, totals, week, records, googleId, canUnlinkGoogle, canUnlinkLine] = await Promise.all([
    getPrivate(runner.id).then(toPrivateDto),
    lineIdentityOf(runner.id),
    hasEmailIdentity(runner.id),
    activityTotals(runner.id, false),
    weekStats(runner.id, false),
    listRecords(runner.id),
    googleIdentityOf(runner.id),
    hasOtherLoginMethod(runner.id, "google"),
    hasOtherLoginMethod(runner.id, "line"),
  ]);
  const stats = computeStats(records);
  const bestPb = Object.entries(stats.pbs)[0];

  const menu: { href: string; label: string; sub: string; tone: "lime" | "bib" | "plain"; icon: React.ReactNode }[] = [
    {
      href: "/me/activities",
      label: m.activities.my,
      sub: `${fmtKm2(totals.totalM)} ${m.activities.km} · ${totals.count} ${m.activities.times}`,
      tone: "lime",
      icon: <path d="M4 19h16M6 15l4-6 3 4 2-2 3 4" />,
    },
    {
      href: "/me/records",
      label: m.records.title,
      sub: `${records.length} ${m.records.eventCount} · ${m.records.verified} ${stats.verifiedCount}`,
      tone: "bib",
      icon: <path d="M8 21h8M12 17v4M6 3h12v6a6 6 0 0 1-12 0V3zM6 5H3v3a3 3 0 0 0 3 3M18 5h3v3a3 3 0 0 1-3 3" />,
    },
    { href: "/me/registrations", label: m.events.myRegistrations, sub: "e-BIB, สลิป, สถานะการสมัคร", tone: "plain", icon: <path d="M4 7h16v12H4zM4 11h16M9 15h6" /> },
    { href: "/me/events", label: m.events.mine, sub: "งานที่คุณเป็นผู้จัดหรือทีมงาน", tone: "plain", icon: <path d="M3 5h18v16H3zM3 10h18M8 3v4M16 3v4" /> },
    ...((await hasVolunteered(runner.id))
      ? [{ href: "/me/volunteer", label: "งานอาสาของฉัน", sub: "ตำแหน่ง เช็กอินวันงาน บัญชีรับค่าตอบแทน", tone: "plain" as const, icon: <path d="M7 11V7a2 2 0 0 1 4 0v4M11 10V5a2 2 0 0 1 4 0v6M15 10V7a2 2 0 0 1 4 0v6a7 7 0 0 1-7 7h-1a7 7 0 0 1-6-3l-2-3a2 2 0 0 1 3-2l1 1" /> }]
      : []),
    ...((await hasOpsRole(runner.id)) || (await myTeams(runner.id)).length
      ? [{ href: "/ops", label: "ห้องควบคุมวันงาน", sub: "เส้นทาง จุดประจำการ ทีมงาน ทีมอาสา", tone: "plain" as const, icon: <path d="M4 20l5-14 3 8 3-5 5 11M3 20h18" /> }]
      : []),
    { href: `/@${runner.handle}`, label: m.me.publicProfile, sub: `runkup.com/@${runner.handle}`, tone: "plain", icon: <path d="M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18" /> },
  ];
  const toneCls = { lime: "bg-lime text-navy", bib: "bg-bib text-navy", plain: "bg-surface-2 text-ink" };

  return (
    <main className="mx-auto max-w-md px-4 py-8">
      <div className="relative">
        <BibCard runnerId={runner.runnerId} nickname={runner.nickname} handle={runner.handle} line={runner.province} avatarUrl={runner.avatarPath ? fileUrl(runner.avatarPath) : null} />
        <AvatarUpload hasAvatar={Boolean(runner.avatarPath)} />
      </div>

      <div className="mt-4 grid grid-cols-3 gap-2">
        <Tile label={m.activities.title} value={fmtKm2(totals.totalM)} unit={m.activities.km} accent="lime" />
        <Tile label={m.activities.tabRace} value={String(records.length)} unit={m.records.eventCount} accent="bib" />
        <Tile label={bestPb ? `PB ${PB_LABELS[bestPb[0]] ?? bestPb[0]}` : m.records.pb} value={bestPb ? fmtTime(bestPb[1]) : "-"} accent="bib" />
      </div>

      <div className="mt-3">
        <WeekStrip week={week} />
      </div>

      <nav className="mt-5 divide-y divide-bone-2 overflow-hidden rounded-[var(--radius-card)] border border-bone-2 bg-surface">
        {menu.map((it) => (
          <Link key={it.href} href={it.href} className="flex items-center gap-3 px-4 py-3 hover:bg-surface-2">
            <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${toneCls[it.tone]}`}>
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                {it.icon}
              </svg>
            </span>
            <span className="min-w-0 flex-1">
              <span className="block font-semibold leading-tight">{it.label}</span>
              <span className="block truncate text-xs text-smoke">{it.sub}</span>
            </span>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" className="shrink-0 text-smoke" aria-hidden="true">
              <path d="M9 5l7 7-7 7" />
            </svg>
          </Link>
        ))}
        <LineSection linked={Boolean(lineId)} hasEmail={hasEmail || canUnlinkLine} />
        <GoogleSection linked={Boolean(googleId)} canUnlink={canUnlinkGoogle} />
      </nav>
      <div className="mt-3">
        <InstallApp variant="inline" />
      </div>

      <h1 className="mt-10 mb-4 text-3xl font-bold">{m.me.title}</h1>
      <ProfileForm runner={toRunnerDto(runner)} priv={priv} />
    </main>
  );
}

function Tile({ label, value, unit, accent }: { label: string; value: string; unit?: string; accent: "lime" | "bib" }) {
  return (
    <div className="rounded-[var(--radius-card)] border border-bone-2 bg-surface px-3 py-2.5">
      <div className="text-[11px] text-smoke">{label}</div>
      <div className={`font-display text-xl font-bold leading-tight tabular-nums ${accent === "lime" ? "text-lime-ink" : "text-bib-ink"}`}>
        {value}
        {unit ? <span className="ml-1 text-[11px] font-medium text-smoke">{unit}</span> : null}
      </div>
    </div>
  );
}
