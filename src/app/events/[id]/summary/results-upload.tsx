"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { ErrorBox } from "@/components/ui";
import { getMessages } from "@/i18n";

const m = getMessages();

type Report = { applied: number; unmatchedBibs: string[]; missingCheckedIn: { bibNumber: string; handle: string; nickname: string }[]; errors: { line: number; message: string }[] };

// อัปโหลดผลการแข่งขัน CSV + รายงานผล
export function ResultsUpload({ eventId }: { eventId: number }) {
  const router = useRouter();
  const ref = useRef<HTMLInputElement>(null);
  const [report, setReport] = useState<Report | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function upload(file: File) {
    setBusy(true);
    setError(null);
    setReport(null);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await fetch(`/api/v1/events/${eventId}/results`, { method: "POST", body: fd });
      const json = (await res.json()) as { data?: Report; error?: { message: string } };
      if (!res.ok || !json.data) throw new Error(json.error?.message ?? m.errors.generic);
      setReport(json.data);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : m.errors.generic);
    } finally {
      setBusy(false);
      if (ref.current) ref.current.value = "";
    }
  }

  return (
    <div className="rounded-[var(--radius-card)] border border-bone-2 bg-surface p-4">
      <h3 className="font-bold">{m.results.upload}</h3>
      <p className="mb-3 text-xs text-smoke">{m.results.hint}</p>
      <label className={`inline-block cursor-pointer rounded-lg bg-ink px-4 py-2 text-sm font-semibold text-bone ${busy ? "opacity-60" : ""}`}>
        {busy ? m.results.uploading : m.results.choose}
        <input ref={ref} type="file" accept=".csv,text/csv" className="hidden" disabled={busy} onChange={(e) => e.target.files?.[0] && upload(e.target.files[0])} />
      </label>
      <ErrorBox message={error} />
      {report ? (
        <div role="status" className="mt-3 space-y-2 text-sm">
          <p className="font-medium text-track">
            {m.results.applied} {report.applied}
          </p>
          {report.unmatchedBibs.length ? (
            <p className="text-danger">
              {m.results.unmatched}: {report.unmatchedBibs.join(", ")}
            </p>
          ) : null}
          {report.missingCheckedIn.length ? (
            <p>
              {m.results.missing}: {report.missingCheckedIn.map((x) => `${x.bibNumber} ${x.nickname}`).join(", ")}
            </p>
          ) : null}
          {report.errors.length ? (
            <ul className="list-disc pl-5 text-danger">
              {report.errors.slice(0, 10).map((e) => (
                <li key={e.line}>
                  {m.results.line} {e.line}: {e.message}
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
