"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { ErrorBox } from "@/components/ui";
import { getMessages } from "@/i18n";
import { clientApi, ClientApiError } from "@/lib/client-api";

const m = getMessages();

type Props = {
  eventId: number;
  loggedIn: boolean;
  registrationOpen: boolean;
  closedReason: "not_open" | "closed" | null;
  myRegistrationId: number | null;
  participantCount: number;
};

// แถบล่างติดจอสำหรับนัดวิ่ง/Virtual: จำนวนคนไป + ปุ่มเข้าร่วม (เขียวมะนาว) / ยกเลิก
export function JoinButton({ eventId, loggedIn, registrationOpen, closedReason, myRegistrationId, participantCount }: Props) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function join() {
    setBusy(true);
    setError(null);
    try {
      await clientApi("POST", `/api/v1/events/${eventId}/registrations`, {});
      router.refresh();
    } catch (err) {
      setError(err instanceof ClientApiError ? err.message : m.errors.generic);
    } finally {
      setBusy(false);
    }
  }

  async function leave() {
    if (!myRegistrationId || !confirm(m.events.confirmLeave)) return;
    setBusy(true);
    setError(null);
    try {
      await clientApi("POST", `/api/v1/registrations/${myRegistrationId}/cancel`);
      router.refresh();
    } catch (err) {
      setError(err instanceof ClientApiError ? err.message : m.errors.generic);
    } finally {
      setBusy(false);
    }
  }

  const btn = "flex flex-1 items-center justify-center rounded-full px-5 py-3.5 font-display text-base font-bold transition disabled:opacity-50";

  return (
    <>
      {error ? (
        <div className="mt-4">
          <ErrorBox message={error} />
        </div>
      ) : null}
      {myRegistrationId ? (
        <div className="mt-6 rounded-[var(--radius-card)] border border-lime-ink/40 bg-lime-soft px-5 py-4 text-center font-semibold text-lime-ink">✓ {m.events.joined}</div>
      ) : null}
      <div className="fixed inset-x-0 bottom-[calc(3.6rem+env(safe-area-inset-bottom))] z-10 md:bottom-0 border-t border-bone-2 bg-bone/95 backdrop-blur">
        <div className="mx-auto flex max-w-2xl items-center gap-3 px-4 py-3">
          <div className="min-w-0">
            <div className="text-[11px] text-smoke">{m.events.participants}</div>
            <div className="font-display text-2xl font-bold leading-none tabular-nums">{participantCount.toLocaleString("th-TH")}</div>
          </div>
          {myRegistrationId ? (
            <button onClick={leave} disabled={busy} className={`${btn} border border-bone-2 bg-surface text-smoke`}>
              {m.events.leave}
            </button>
          ) : !loggedIn ? (
            <a href={`/login?next=/e/${eventId}`} className={`${btn} bg-lime text-navy`}>
              {m.events.loginToJoin}
            </a>
          ) : registrationOpen ? (
            <button onClick={join} disabled={busy} className={`${btn} bg-lime text-navy hover:bg-track-2`}>
              {busy ? m.auth.saving : m.events.join}
            </button>
          ) : (
            <span className={`${btn} bg-surface-2 text-sm text-smoke`}>{closedReason === "not_open" ? m.events.registrationNotOpen : m.events.registrationClosed}</span>
          )}
        </div>
      </div>
    </>
  );
}
