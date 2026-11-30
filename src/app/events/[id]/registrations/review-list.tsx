"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { ErrorBox } from "@/components/ui";
import { getMessages } from "@/i18n";
import { clientApi, ClientApiError } from "@/lib/client-api";
import { fmtDateTime } from "@/lib/format";

const m = getMessages();

type Row = {
  id: number;
  status: string;
  totalAmount: number;
  bibNumber: string | null;
  reviewNote: string | null;
  createdAt: string | Date;
  distance: { label: string } | null;
  addons: { name: string; price: number }[];
  runner?: { nickname: string; handle: string; fullName: string; runnerId: string };
  slips?: { id: number; url: string; status: string; uploadedAt: string | Date }[];
  event?: { id: number; title: string; slug: string };
};

const tone: Record<string, string> = {
  confirmed: "bg-track-soft text-track-2",
  pending_payment: "bg-bib-soft text-ink",
  pending_review: "bg-bib-soft text-ink",
  rejected: "bg-danger-soft text-danger",
  cancelled: "bg-bone-2 text-smoke",
  expired: "bg-bone-2 text-smoke",
};

// รายการผู้สมัคร + ปุ่มผ่าน/ไม่ผ่านสำหรับที่รอตรวจ
export function ReviewList({ rows }: { rows: Row[] }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<number | null>(null);

  async function act(id: number, outcome: "confirm" | "reject") {
    let note: string | undefined;
    if (outcome === "reject") {
      const v = prompt(m.review.rejectPrompt);
      if (!v) return;
      note = v;
    }
    setBusy(id);
    setError(null);
    try {
      await clientApi("POST", `/api/v1/registrations/${id}/review`, { outcome, note });
      router.refresh();
    } catch (err) {
      setError(err instanceof ClientApiError ? err.message : m.errors.generic);
    } finally {
      setBusy(null);
    }
  }

  if (rows.length === 0) return <p className="rounded-[var(--radius-card)] border border-dashed border-ink/30 p-8 text-center text-smoke">{m.review.empty}</p>;

  return (
    <div className="space-y-3">
      <ErrorBox message={error} />
      {rows.map((r) => {
        const latest = r.slips?.[0];
        return (
          <div key={r.id} className="rounded-[var(--radius-card)] border border-bone-2 bg-surface p-4">
            {r.event ? (
              <a href={`/events/${r.event.id}/registrations`} className="mb-2 block truncate text-xs font-semibold text-smoke underline">
                {r.event.title}
              </a>
            ) : null}
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="truncate font-semibold">
                  {r.runner?.nickname} <span className="font-normal text-smoke">@{r.runner?.handle}</span>
                </div>
                <div className="truncate text-sm text-smoke">
                  {r.runner?.fullName} · {r.runner?.runnerId}
                </div>
                <div className="mt-1 text-sm">
                  {r.distance?.label}
                  {r.addons.length ? ` + ${r.addons.map((a) => a.name).join(", ")}` : ""} · <span className="font-semibold">{r.totalAmount.toLocaleString("th-TH")} {m.race.baht}</span>
                  {r.bibNumber ? <span className="ml-2 font-display font-bold">BIB {r.bibNumber}</span> : null}
                </div>
              </div>
              <span className={`shrink-0 rounded px-2 py-0.5 text-xs font-semibold ${tone[r.status] ?? "bg-bone-2"}`}>{m.events.regStatus[r.status]}</span>
            </div>
            {latest ? (
              <div className="mt-3 flex items-center gap-3">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <a href={latest.url} target="_blank" rel="noreferrer">
                  <img src={latest.url} alt="slip" className="h-20 w-20 rounded-lg border border-bone-2 object-cover" />
                </a>
                <div className="text-xs text-smoke">
                  {m.review.openSlip} · {fmtDateTime(latest.uploadedAt)}
                  {r.slips && r.slips.length > 1 ? ` · ${r.slips.length} ใบ` : ""}
                </div>
              </div>
            ) : (
              <div className="mt-2 text-xs text-smoke">{m.review.noSlip}</div>
            )}
            {r.reviewNote && r.status === "rejected" ? <p className="mt-2 text-xs text-danger">{r.reviewNote}</p> : null}
            {r.status === "pending_review" ? (
              <div className="mt-3 flex gap-2">
                <button onClick={() => act(r.id, "confirm")} disabled={busy === r.id} className="flex-1 rounded-lg bg-track px-4 py-2.5 font-semibold text-primary-fg disabled:opacity-50">
                  ✓ {m.review.confirm}
                </button>
                <button onClick={() => act(r.id, "reject")} disabled={busy === r.id} className="rounded-lg border border-danger/40 px-4 py-2.5 font-semibold text-danger disabled:opacity-50">
                  {m.review.reject}
                </button>
              </div>
            ) : null}
          </div>
        );
      })}
    </div>
  );
}
