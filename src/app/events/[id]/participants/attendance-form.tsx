"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button, ErrorBox } from "@/components/ui";
import { getMessages } from "@/i18n";
import { clientApi, ClientApiError } from "@/lib/client-api";

const m = getMessages();

type Row = { id: number; status: string; checkedInAt: string | Date | null; runner?: { nickname: string; handle: string; fullName: string; runnerId: string; avatarUrl?: string | null } };

// หน้าเช็กชื่อของผู้จัด (มือถือ): ติ๊กคนที่มาแล้วกดบันทึก
export function AttendanceForm({ eventId, rows }: { eventId: number; rows: Row[] }) {
  const router = useRouter();
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);

  const pending = rows.filter((r) => !r.checkedInAt);
  const toggle = (id: number) =>
    setSelected((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  async function save() {
    setBusy(true);
    setError(null);
    try {
      const res = await clientApi<{ checkedIn: number }>("POST", `/api/v1/events/${eventId}/attendance`, { registrationIds: [...selected] });
      setSaved(res.checkedIn);
      setSelected(new Set());
      router.refresh();
    } catch (err) {
      setError(err instanceof ClientApiError ? err.message : m.errors.generic);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <div className="mb-3 flex items-center justify-between text-sm">
        <span className="text-smoke">
          {m.checkin.checkedIn} {rows.length - pending.length}/{rows.length}
        </span>
        {pending.length ? (
          <button type="button" onClick={() => setSelected(new Set(pending.map((r) => r.id)))} className="text-track underline">
            {m.checkin.markAll}
          </button>
        ) : null}
      </div>
      <ol className="divide-y divide-bone-2 border-y border-bone-2">
        {rows.map((r, i) => {
          const done = Boolean(r.checkedInAt);
          const on = selected.has(r.id);
          return (
            <li key={r.id}>
              <label className={`flex cursor-pointer items-center gap-3 py-3 ${done ? "opacity-60" : ""}`}>
                <span className="w-6 text-right font-display text-lg font-bold text-smoke tabular-nums">{i + 1}</span>
                {r.runner?.avatarUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={r.runner.avatarUrl} alt="" className="h-9 w-9 shrink-0 rounded-full object-cover" />
                ) : (
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-bone-2 text-sm font-bold">{r.runner?.nickname?.slice(0, 1)}</span>
                )}
                <div className="min-w-0 flex-1">
                  <div className="truncate font-semibold">
                    {r.runner?.nickname} <span className="font-normal text-smoke">@{r.runner?.handle}</span>
                  </div>
                  <div className="truncate text-sm text-smoke">
                    {r.runner?.fullName} · {r.runner?.runnerId}
                  </div>
                </div>
                {done ? (
                  <span className="rounded bg-track-soft px-2 py-0.5 text-xs font-semibold text-track-2">✓ {m.checkin.checkedIn}</span>
                ) : (
                  <input type="checkbox" checked={on} onChange={() => toggle(r.id)} className="h-6 w-6 accent-track" aria-label={m.checkin.mark} />
                )}
              </label>
            </li>
          );
        })}
      </ol>
      <div className="sticky bottom-0 mt-4 space-y-2 bg-bone/95 py-3 backdrop-blur">
        <ErrorBox message={error} />
        {saved !== null ? (
          <p className="text-sm font-medium text-track">
            {m.checkin.saved} ({saved})
          </p>
        ) : null}
        <Button onClick={save} loading={busy} disabled={selected.size === 0} className="w-full">
          {m.checkin.save} {selected.size ? `(${selected.size})` : ""}
        </Button>
      </div>
    </div>
  );
}
