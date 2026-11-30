"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { ErrorBox } from "@/components/ui";
import { getMessages } from "@/i18n";
import { clientApi, ClientApiError } from "@/lib/client-api";
import { fmtDateTime } from "@/lib/format";

const m = getMessages();
type Row = { id: number; photoUrl: string; distanceM: number; durationSec: number | null; status: string; reviewNote: string | null; createdAt: string | Date; runner: { nickname: string; handle: string; runnerId: string } };

export function SubmissionReviewList({ rows }: { rows: Row[] }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<number | null>(null);

  async function act(id: number, outcome: "approve" | "reject") {
    let note: string | undefined;
    if (outcome === "reject") {
      const v = prompt(m.review.rejectPrompt);
      if (!v) return;
      note = v;
    }
    setBusy(id);
    setError(null);
    try {
      await clientApi("POST", `/api/v1/submissions/${id}/review`, { outcome, note });
      router.refresh();
    } catch (err) {
      setError(err instanceof ClientApiError ? err.message : m.errors.generic);
    } finally {
      setBusy(null);
    }
  }

  if (!rows.length) return <p className="rounded-[var(--radius-card)] border border-dashed border-ink/30 p-8 text-center text-smoke">{m.review.empty}</p>;
  return (
    <div className="space-y-3">
      <ErrorBox message={error} />
      {rows.map((r) => (
        <div key={r.id} className="flex gap-3 rounded-[var(--radius-card)] border border-bone-2 bg-surface p-3">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <a href={r.photoUrl} target="_blank" rel="noreferrer" className="shrink-0">
            <img src={r.photoUrl} alt="" className="h-24 w-24 rounded-lg border border-bone-2 object-cover" />
          </a>
          <div className="min-w-0 flex-1">
            <div className="font-semibold">
              {r.runner.nickname} <span className="font-normal text-smoke">@{r.runner.handle}</span>
            </div>
            <div className="font-display text-2xl font-bold">
              {(r.distanceM / 1000).toFixed(2)} กม.
              {r.durationSec ? <span className="ml-2 text-base font-normal text-smoke">{Math.floor(r.durationSec / 60)} นาที</span> : null}
            </div>
            <div className="text-xs text-smoke">{fmtDateTime(r.createdAt)}</div>
            {r.status === "pending" ? (
              <div className="mt-2 flex gap-2">
                <button onClick={() => act(r.id, "approve")} disabled={busy === r.id} className="rounded-lg bg-track px-3 py-1.5 text-sm font-semibold text-primary-fg disabled:opacity-50">
                  ✓ {m.virtual.approve}
                </button>
                <button onClick={() => act(r.id, "reject")} disabled={busy === r.id} className="rounded-lg border border-danger/40 px-3 py-1.5 text-sm font-semibold text-danger disabled:opacity-50">
                  {m.virtual.reject}
                </button>
              </div>
            ) : (
              <span className={`mt-2 inline-block rounded px-2 py-0.5 text-xs font-semibold ${r.status === "approved" ? "bg-track-soft text-track-2" : "bg-danger-soft text-danger"}`}>
                {m.virtual.status[r.status]}
                {r.reviewNote ? ` · ${r.reviewNote}` : ""}
              </span>
            )}
          </div>
        </div>
      ))}
    </div>
  );
}
