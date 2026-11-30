"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { ErrorBox } from "@/components/ui";
import { getMessages } from "@/i18n";
import { clientApi, ClientApiError } from "@/lib/client-api";
import { fmtDateTime } from "@/lib/format";

const m = getMessages();

type Props = { linked: boolean; lastSyncAt: string | Date | null; configured: boolean };

function Inner({ linked, lastSyncAt, configured }: Props) {
  const router = useRouter();
  const params = useSearchParams();
  const justLinked = params.get("strava") === "linked";
  const imported = params.get("imported");
  const errCode = params.get("strava_error");
  const [error, setError] = useState<string | null>(errCode ? (m.strava.errors[errCode] ?? m.errors.generic) : null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(justLinked ? m.strava.linkedMsg.replace("{n}", imported ?? "0") : null);

  async function sync() {
    setBusy(true);
    setError(null);
    try {
      const r = await clientApi<{ imported: number; skipped: number }>("POST", "/api/v1/me/strava");
      setMsg(m.strava.synced.replace("{n}", String(r.imported)));
      router.refresh();
    } catch (err) {
      setError(err instanceof ClientApiError ? err.message : m.errors.generic);
    } finally {
      setBusy(false);
    }
  }
  async function unlink() {
    if (!confirm(m.strava.confirmUnlink)) return;
    setBusy(true);
    setError(null);
    try {
      await clientApi("DELETE", "/api/v1/me/strava");
      setMsg(null);
      router.refresh();
    } catch (err) {
      setError(err instanceof ClientApiError ? err.message : m.errors.generic);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="rounded-[var(--radius-card)] border border-bone-2 bg-surface px-4 py-3">
      <div className="flex items-center gap-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#fc4c02] text-white" aria-hidden="true">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor">
            <path d="M15.4 17.6l-2.3-4.5h-3.4l5.7 11.3 5.7-11.3h-3.4zM10.2 0L2 16.2h4.8l3.4-6.8 3.4 6.8h4.8z" />
          </svg>
        </span>
        <div className="min-w-0 flex-1">
          <div className="font-semibold leading-tight">{linked ? m.strava.linked : m.strava.notLinked}</div>
          <div className="truncate text-xs text-smoke">{linked ? (lastSyncAt ? `${m.strava.lastSync} ${fmtDateTime(lastSyncAt)}` : m.strava.autoHint) : m.strava.hint}</div>
        </div>
        {linked ? (
          <div className="flex shrink-0 items-center gap-2">
            <button type="button" onClick={sync} disabled={busy} className="rounded-full bg-lime px-3 py-1.5 text-xs font-semibold text-navy disabled:opacity-50">
              {busy ? m.strava.syncing : m.strava.syncNow}
            </button>
            <button type="button" onClick={unlink} disabled={busy} className="text-xs text-smoke underline disabled:opacity-50">
              {m.strava.unlink}
            </button>
          </div>
        ) : configured ? (
          <a href="/api/v1/auth/strava/start?next=/me/activities" className="shrink-0 rounded-full bg-[#fc4c02] px-3 py-1.5 text-xs font-semibold text-white">
            {m.strava.connect}
          </a>
        ) : (
          <span className="shrink-0 rounded-md bg-surface-2 px-2 py-1 text-[11px] text-smoke">{m.strava.notConfigured}</span>
        )}
      </div>
      {msg ? <p className="mt-2 text-xs font-medium text-lime-ink">{msg}</p> : null}
      <ErrorBox message={error} />
    </div>
  );
}

// การ์ดเชื่อม Strava บนหน้า /me/activities (Garmin/Coros/Apple Watch ที่ซิงก์เข้า Strava จะมาด้วย)
export function StravaSection(props: Props) {
  return (
    <Suspense>
      <Inner {...props} />
    </Suspense>
  );
}
