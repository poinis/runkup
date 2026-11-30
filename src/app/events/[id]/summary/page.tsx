import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getMessages } from "@/i18n";
import { fmtDateTime } from "@/lib/format";
import { getEventByIdOrSlug, roleOf } from "@/services/events";
import { currentRunner } from "@/services/sessions";
import { eventSummary } from "@/services/summary";
import { ResultsUpload } from "./results-upload";

export const dynamic = "force-dynamic";

// แดชบอร์ดผู้จัด: ยอดผู้สมัคร/ต่อระยะ/เสื้อ (ticket 14 เพิ่มผลการแข่งขัน)
export default async function EventSummaryPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const runner = await currentRunner();
  if (!runner) redirect("/login");
  const event = await getEventByIdOrSlug(id);
  if (!event) notFound();
  const role = await roleOf(event.id, runner.id);
  if (!role && !runner.isAdmin) notFound();
  const m = getMessages();
  const s = await eventSummary(event);
  const baht = (n: number) => `${n.toLocaleString("th-TH")} ${m.race.baht}`;

  return (
    <main className="mx-auto max-w-2xl px-4 py-6">
      <p className="text-sm text-smoke">
        <Link href={`/e/${event.slug}`} className="underline">
          {event.title}
        </Link>
      </p>
      <h1 className="mb-5 text-4xl font-bold leading-none">{m.summary.title}</h1>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label={m.summary.confirmed} value={String(s.registrations.confirmed)} />
        <Stat label={m.summary.pending} value={String(s.registrations.pendingPayment + s.registrations.pendingReview)} />
        <Stat label={m.summary.amount} value={baht(s.registrations.confirmedAmount)} />
        <Stat label={m.summary.checkedIn} value={`${s.registrations.checkedIn} / ${s.registrations.kitReceived} ${m.summary.kit}`} small />
      </div>

      {role === "organizer" ? (
        <Link href={`/ops/${event.id}`} className="mt-6 flex items-center gap-3 rounded-[var(--radius-card)] border border-bone-2 bg-surface px-4 py-4">
          <span className="min-w-0 flex-1">
            <span className="block text-lg font-bold">ห้องควบคุมวันงาน</span>
            <span className="block text-sm text-smoke">{event.opsEnabledAt ? "เส้นทางแต่ละระยะ จุดประจำการ และทีมงานภาคสนาม" : "เปิดใช้เพื่อวางแผนเส้นทาง จุดประจำการ และทีมงานวันงาน"}</span>
          </span>
          <span aria-hidden="true" className="text-smoke">›</span>
        </Link>
      ) : null}

      <h2 className="mt-8 mb-2 text-2xl font-bold">{m.summary.perDistance}</h2>
      <table className="w-full text-sm">
        <thead className="text-left text-xs text-smoke">
          <tr>
            <th className="py-1">{m.race.distances}</th>
            <th className="py-1 text-right">{m.summary.confirmed}</th>
            <th className="py-1 text-right">{m.summary.pending}</th>
            <th className="py-1 text-right">{m.summary.quota}</th>
            <th className="py-1 text-right">{m.summary.left}</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-bone-2 border-y border-bone-2">
          {s.distances.map((d) => (
            <tr key={d.id}>
              <td className="py-2 font-semibold">{d.label}</td>
              <td className="py-2 text-right tabular-nums">{d.confirmed}</td>
              <td className="py-2 text-right tabular-nums text-smoke">{d.pending}</td>
              <td className="py-2 text-right tabular-nums">{d.quota}</td>
              <td className="py-2 text-right tabular-nums">{d.left}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <h2 className="mt-8 mb-2 text-2xl font-bold">{m.results.title}</h2>
      <p className="mb-3 text-sm text-smoke">
        {m.results.uploaded} {s.results.uploaded} · {m.results.matched} {s.results.matched}
        {s.results.uploadedAt ? ` · ${m.results.lastUpload} ${fmtDateTime(s.results.uploadedAt)}` : ""}
      </p>
      <ResultsUpload eventId={event.id} />

      {s.shirts.mode !== "none" ? (
        <>
          <h2 className="mt-8 mb-1 text-2xl font-bold">{m.shirt.summaryTitle}</h2>
          <p className="mb-2 text-xs text-smoke">
            {m.shirt.summaryHint}
            {s.shirts.cutoffAt ? ` · ${m.shirt.cutoffAt} ${fmtDateTime(s.shirts.cutoffAt)}` : ""}
          </p>
          <table className="w-full text-sm">
            <thead className="text-left text-xs text-smoke">
              <tr>
                <th className="py-1">{m.shirt.sizes}</th>
                <th className="py-1 text-right">{m.summary.confirmed}</th>
                <th className="py-1 text-right">pending</th>
                <th className="py-1 text-right">{m.shirt.stock}</th>
                <th className="py-1 text-right">{m.shirt.left}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-bone-2 border-y border-bone-2">
              {s.shirts.sizes.map((sz) => {
                const row = s.shirts.summary.find((x) => x.label === sz.label)!;
                return (
                  <tr key={sz.label}>
                    <td className="py-2 font-semibold">{sz.label}</td>
                    <td className="py-2 text-right tabular-nums">{row.confirmed}</td>
                    <td className="py-2 text-right tabular-nums text-smoke">{row.pending}</td>
                    <td className="py-2 text-right tabular-nums">{sz.stock === null ? m.shirt.unlimited : sz.stock}</td>
                    <td className="py-2 text-right tabular-nums">{sz.left === null ? "-" : sz.left}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </>
      ) : null}
    </main>
  );
}

function Stat({ label, value, small }: { label: string; value: string; small?: boolean }) {
  return (
    <div className="rounded-[var(--radius-card)] border border-bone-2 bg-surface px-4 py-3">
      <div className={`font-display font-bold leading-none tabular-nums ${small ? "text-lg" : "text-3xl"}`}>{value}</div>
      <div className="mt-1 text-xs text-smoke">{label}</div>
    </div>
  );
}
