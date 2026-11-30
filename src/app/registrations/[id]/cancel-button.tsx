"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { ErrorBox } from "@/components/ui";
import { getMessages } from "@/i18n";
import { clientApi, ClientApiError } from "@/lib/client-api";

const m = getMessages();

export function CancelButton({ registrationId }: { registrationId: number }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  async function cancel() {
    if (!confirm(m.reg.confirmCancel)) return;
    setBusy(true);
    try {
      await clientApi("POST", `/api/v1/registrations/${registrationId}/cancel`);
      router.refresh();
    } catch (err) {
      setError(err instanceof ClientApiError ? err.message : m.errors.generic);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="mt-8">
      <button onClick={cancel} disabled={busy} className="text-sm text-smoke underline disabled:opacity-50">
        {m.reg.cancel}
      </button>
      <ErrorBox message={error} />
    </div>
  );
}
