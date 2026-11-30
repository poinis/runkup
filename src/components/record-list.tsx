import Link from "next/link";
import { getMessages } from "@/i18n";
import { fmtDate, fmtKm } from "@/lib/format";
import type { computeStats, toRecordDto } from "@/services/records";

const m = getMessages();

// ชื่อระยะมาตรฐานแบบไทย: 10K = มินิมาราธอน, 21.1K = ฮาล์ฟ, 42.195K = ฟูล
export const PB_LABELS: Record<string, string> = { "5K": "5K", "10K": "มินิ 10K", HM: "ฮาล์ฟ 21.1K", FM: "ฟูล 42.195K" };

export function fmtTime(sec: number | null | undefined): string {
  if (!sec) return "-";
  const h = Math.floor(sec / 3600);
  const mm = Math.floor((sec % 3600) / 60);
  const ss = sec % 60;
  return h > 0 ? `${h}:${String(mm).padStart(2, "0")}:${String(ss).padStart(2, "0")}` : `${mm}:${String(ss).padStart(2, "0")}`;
}

// แถวสถิติรวม: นับทุก record แต่ระบุว่ายืนยันแล้วกี่งาน; PB มาจาก verified เท่านั้น
export function StatsRow({ stats }: { stats: ReturnType<typeof computeStats> }) {
  const pbs = Object.entries(stats.pbs);
  return (
    <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
      <Stat label={m.records.eventCount} value={String(stats.eventCount)} sub={`${m.records.verified} ${stats.verifiedCount}`} />
      <Stat label={m.records.totalDistance} value={fmtKm(stats.totalDistanceM)} sub={`${m.records.verified} ${fmtKm(stats.verifiedDistanceM)}`} />
      {pbs.slice(0, 2).map(([k, v]) => (
        <Stat key={k} label={`${m.records.pb} ${PB_LABELS[k] ?? k}`} value={fmtTime(v)} />
      ))}
    </div>
  );
}

function Stat({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="rounded-[var(--radius-card)] border border-bone-2 bg-surface px-4 py-3">
      <div className="font-display text-3xl font-bold leading-none tabular-nums">{value}</div>
      <div className="mt-1 text-xs text-smoke">{label}</div>
      {sub ? <div className="text-[11px] text-smoke/80">{sub}</div> : null}
    </div>
  );
}

export function RecordList({ records, empty, editable = false }: { records: ReturnType<typeof toRecordDto>[]; empty: string; editable?: boolean }) {
  if (records.length === 0) {
    return <p className="rounded-[var(--radius-card)] border border-dashed border-ink/30 p-6 text-center text-sm text-smoke">{empty}</p>;
  }
  return (
    <ol className="divide-y divide-bone-2 border-y border-bone-2">
      {records.map((r) => (
        <li key={r.id} className="py-3">
          <div className="flex items-center gap-4">
            <div className="w-20 shrink-0 text-sm text-smoke">{fmtDate(r.date)}</div>
            <div className="min-w-0 flex-1">
              <div className="truncate font-semibold">{r.eventTitle}</div>
              <div className="text-sm text-smoke">
                {fmtKm(r.distanceM)}
                {r.finishTimeSec ? ` · ${fmtTime(r.finishTimeSec)}` : ""}
                {r.rank ? ` · อันดับ ${r.rank}` : ""}
              </div>
            </div>
            <span className={`shrink-0 rounded px-2 py-0.5 text-xs font-semibold ${r.verified ? "bg-track-soft text-track-2" : "bg-bone-2 text-smoke"}`}>
              {r.verified ? m.records.verified : m.records.selfReported}
            </span>
            {editable && r.source === "self_reported" ? (
              <Link href={`/me/records/${r.id}/edit`} className="shrink-0 text-sm text-track underline">
                {m.records.edit}
              </Link>
            ) : null}
          </div>
          {r.photoPaths.length ? (
            <div className="mt-2 flex gap-2 overflow-x-auto pl-24">
              {r.photoPaths.map((p) => (
                // eslint-disable-next-line @next/next/no-img-element
                <a key={p} href={p} target="_blank" rel="noreferrer">
                  <img src={p} alt="" className="h-16 w-16 rounded-lg border border-bone-2 object-cover" />
                </a>
              ))}
            </div>
          ) : null}
        </li>
      ))}
    </ol>
  );
}
