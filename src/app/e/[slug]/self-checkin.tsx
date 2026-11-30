"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { ErrorBox } from "@/components/ui";
import { getMessages } from "@/i18n";
import { clientApi, ClientApiError } from "@/lib/client-api";

const m = getMessages();

// ปุ่มเช็กอินเองด้วย GPS (แสดงเฉพาะช่วงเวลาเช็กอินและยังไม่เช็กอิน)
export function SelfCheckin({ eventId, checkedIn }: { eventId: number; checkedIn: boolean }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (checkedIn) {
    return <p className="mt-3 rounded-lg bg-track-soft px-3 py-2 text-sm font-medium text-track-2">{m.checkin.done}</p>;
  }

  function checkin() {
    setError(null);
    if (!navigator.geolocation) return setError(m.checkin.gpsError);
    setBusy(true);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        try {
          await clientApi("POST", `/api/v1/events/${eventId}/meetup-checkin`, { lat: pos.coords.latitude, lng: pos.coords.longitude });
          router.refresh();
        } catch (err) {
          setError(err instanceof ClientApiError ? err.message : m.errors.generic);
        } finally {
          setBusy(false);
        }
      },
      () => {
        setError(m.checkin.gpsError);
        setBusy(false);
      },
      { enableHighAccuracy: true, timeout: 15_000 },
    );
  }

  return (
    <div className="mt-3">
      <button onClick={checkin} disabled={busy} className="w-full rounded-lg bg-bib px-4 py-3 font-semibold text-ink hover:brightness-95 disabled:opacity-50">
        {busy ? m.checkin.locating : `📍 ${m.checkin.selfCheckin}`}
      </button>
      <p className="mt-1 text-xs text-smoke">{m.checkin.selfCheckinHint}</p>
      <ErrorBox message={error} />
    </div>
  );
}
