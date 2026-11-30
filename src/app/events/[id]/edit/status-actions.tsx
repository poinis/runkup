"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { ErrorBox } from "@/components/ui";
import { getMessages } from "@/i18n";
import { clientApi, ClientApiError } from "@/lib/client-api";
import type { toEventDto } from "@/services/events";

const m = getMessages();

// ปุ่มเปลี่ยนสถานะงาน: เผยแพร่ / ปิดรับ / ยกเลิก
export function StatusActions({ event }: { event: ReturnType<typeof toEventDto> }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function act(action: "publish" | "close" | "cancel") {
    if (action === "cancel" && !confirm(m.events.confirmCancel)) return;
    setError(null);
    setBusy(true);
    try {
      await clientApi("POST", `/api/v1/events/${event.id}/${action}`);
      router.refresh();
    } catch (err) {
      setError(err instanceof ClientApiError ? err.message : m.errors.generic);
    } finally {
      setBusy(false);
    }
  }

  const btn = "rounded-lg px-3 py-2 text-sm font-semibold transition disabled:opacity-50";
  return (
    <div className="mb-6 space-y-2">
      <div className="flex flex-wrap gap-2">
        {event.status === "draft" ? (
          <button disabled={busy} onClick={() => act("publish")} className={`${btn} bg-track text-primary-fg hover:bg-track-2`}>
            {event.type === "race" && event.requiresPayment ? m.race.submitForApproval : m.events.publish}
          </button>
        ) : null}
        {event.status === "published" ? (
          <button disabled={busy} onClick={() => act("close")} className={`${btn} border border-ink/20 bg-surface hover:border-ink`}>
            {m.events.close}
          </button>
        ) : null}
        {["draft", "published", "closed"].includes(event.status) ? (
          <button disabled={busy} onClick={() => act("cancel")} className={`${btn} border border-danger/40 bg-surface text-danger hover:bg-danger-soft`}>
            {m.events.cancel}
          </button>
        ) : null}
      </div>
      <ErrorBox message={error} />
    </div>
  );
}
