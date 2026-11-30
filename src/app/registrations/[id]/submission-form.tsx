"use client";

import { useRouter } from "next/navigation";
import { useRef, useState, type FormEvent } from "react";
import { Button, ErrorBox, Field, Input } from "@/components/ui";
import { getMessages } from "@/i18n";
import { fmtDateTime } from "@/lib/format";

const m = getMessages();

type Sub = { id: number; photoUrl: string; distanceM: number; durationSec: number | null; status: string; reviewNote: string | null; createdAt: string | Date };
type Props = { registrationId: number; submissions: Sub[]; cumulative: boolean; targetM: number; windowOpen: boolean; endsAt: string | null; approvedM: number };

function parseTime(v: string): number | null {
  const t = v.trim();
  if (!t) return null;
  const parts = t.split(":").map(Number);
  if (parts.some((x) => !Number.isFinite(x))) return null;
  const [h, mm, s] = parts.length === 3 ? parts : parts.length === 2 ? [0, ...parts] : [0, 0, parts[0]];
  return h * 3600 + mm * 60 + s;
}

// ส่งหลักฐาน Virtual Run: ภาพหน้าจอ + ระยะ (+ เวลา) และดูประวัติที่ส่ง
export function SubmissionForm({ registrationId, submissions, cumulative, targetM, windowOpen, endsAt, approvedM }: Props) {
  const router = useRouter();
  const fileRef = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const pending = submissions.some((s) => s.status === "pending");
  const done = !cumulative && submissions.some((s) => s.status === "approved");
  const canSubmit = windowOpen && !pending && !done;

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const file = fileRef.current?.files?.[0];
    if (!file) return setError(m.virtual.photoRequired);
    setBusy(true);
    setError(null);
    try {
      const fd = new FormData();
      fd.append("photo", file);
      fd.append("distanceM", String(Math.round(Number(f.get("distanceKm")) * 1000)));
      const sec = parseTime(String(f.get("time") ?? ""));
      if (sec) fd.append("durationSec", String(sec));
      const res = await fetch(`/api/v1/registrations/${registrationId}/submissions`, { method: "POST", body: fd });
      const json = (await res.json()) as { error?: { message: string } };
      if (!res.ok) throw new Error(json.error?.message ?? m.errors.generic);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : m.errors.generic);
    } finally {
      setBusy(false);
    }
  }

  const tone: Record<string, string> = { approved: "bg-track-soft text-track-2", rejected: "bg-danger-soft text-danger", pending: "bg-bib-soft text-ink" };

  return (
    <div className="mt-6 rounded-[var(--radius-card)] border-2 border-ink bg-surface p-5">
      <h2 className="text-xl font-bold">{m.virtual.title}</h2>
      <p className="text-sm text-smoke">
        {m.virtual.target} {(targetM / 1000).toFixed(targetM % 1000 ? 1 : 0)} กม.{cumulative ? ` (${m.virtual.cumulative})` : ""}
        {cumulative ? ` · ${m.virtual.approvedSoFar} ${(approvedM / 1000).toFixed(1)} กม.` : ""}
        {endsAt ? ` · ${m.virtual.until} ${fmtDateTime(endsAt)}` : ""}
      </p>
      {canSubmit ? (
        <form onSubmit={onSubmit} className="mt-4 space-y-3">
          <Field label={m.virtual.photo} hint={m.virtual.photoHint}>
            <input ref={fileRef} type="file" accept="image/*" required className="block w-full text-sm" />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label={m.virtual.distanceKm}>
              <Input name="distanceKm" type="number" step="any" min="0.1" required />
            </Field>
            <Field label={m.virtual.time}>
              <Input name="time" placeholder="เช่น 1:02:30" />
            </Field>
          </div>
          <ErrorBox message={error} />
          <Button type="submit" loading={busy} className="w-full">
            {m.virtual.submit}
          </Button>
        </form>
      ) : (
        <p className="mt-3 rounded-lg bg-bone-2 px-3 py-2 text-sm text-smoke">{done ? m.virtual.done : pending ? m.virtual.pending : m.virtual.closed}</p>
      )}
      {submissions.length ? (
        <ul className="mt-4 divide-y divide-bone-2 border-t border-bone-2 text-sm">
          {submissions.map((s) => (
            <li key={s.id} className="flex items-center gap-3 py-2">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <a href={s.photoUrl} target="_blank" rel="noreferrer">
                <img src={s.photoUrl} alt="" className="h-12 w-12 rounded border border-bone-2 object-cover" />
              </a>
              <div className="flex-1">
                {(s.distanceM / 1000).toFixed(2)} กม.{s.durationSec ? ` · ${Math.floor(s.durationSec / 60)} นาที` : ""}
                <div className="text-xs text-smoke">{fmtDateTime(s.createdAt)}</div>
                {s.reviewNote && s.status === "rejected" ? <div className="text-xs text-danger">{s.reviewNote}</div> : null}
              </div>
              <span className={`rounded px-2 py-0.5 text-xs font-semibold ${tone[s.status]}`}>{m.virtual.status[s.status]}</span>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
