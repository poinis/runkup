"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { ErrorBox } from "@/components/ui";
import { clientApi, ClientApiError } from "@/lib/client-api";

export function EnableOpsButton({ eventId }: { eventId: number }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <>
      <ErrorBox message={error} />
      <button
        type="button"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          setError(null);
          try {
            await clientApi("POST", `/api/v1/ops/events/${eventId}/enable`);
            router.refresh();
          } catch (e) {
            setError(e instanceof ClientApiError ? e.message : "เปิดไม่สำเร็จ");
            setBusy(false);
          }
        }}
        className="mt-3 inline-flex h-11 items-center rounded-full bg-navy px-5 text-sm font-semibold text-[#f3f2ec] disabled:opacity-60"
      >
        {busy ? "กำลังเปิด…" : "เปิดห้องควบคุมวันงาน"}
      </button>
    </>
  );
}
