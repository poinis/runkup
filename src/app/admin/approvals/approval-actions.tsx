"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { ErrorBox } from "@/components/ui";
import { getMessages } from "@/i18n";
import { clientApi, ClientApiError } from "@/lib/client-api";

const m = getMessages();

export function ApprovalActions({ eventId }: { eventId: number }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function act(action: "approve" | "reject") {
    let note: string | undefined;
    if (action === "reject") {
      const v = prompt(m.admin.rejectPrompt);
      if (!v) return;
      note = v;
    }
    setBusy(true);
    setError(null);
    try {
      await clientApi("POST", `/api/v1/admin/events/${eventId}/${action}`, note ? { note } : {});
      router.refresh();
    } catch (err) {
      setError(err instanceof ClientApiError ? err.message : m.errors.generic);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mt-4">
      <div className="flex gap-2">
        <button onClick={() => act("approve")} disabled={busy} className="rounded-lg bg-track px-4 py-2 text-sm font-semibold text-primary-fg disabled:opacity-50">
          {m.admin.approve}
        </button>
        <button onClick={() => act("reject")} disabled={busy} className="rounded-lg border border-danger/40 px-4 py-2 text-sm font-semibold text-danger disabled:opacity-50">
          {m.admin.reject}
        </button>
      </div>
      <ErrorBox message={error} />
    </div>
  );
}
