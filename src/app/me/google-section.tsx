"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { ErrorBox } from "@/components/ui";
import { getMessages } from "@/i18n";
import { clientApi, ClientApiError } from "@/lib/client-api";

const m = getMessages();

// แถวสถานะการผูก Google ในเมนูหน้า /me
export function GoogleSection({ linked, canUnlink }: { linked: boolean; canUnlink: boolean }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function unlink() {
    setBusy(true);
    setError(null);
    try {
      await clientApi("DELETE", "/api/v1/me/google");
      router.refresh();
    } catch (err) {
      setError(err instanceof ClientApiError ? err.message : m.errors.generic);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex items-center gap-3 px-4 py-3">
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white ring-1 ring-bone-2">
        <svg width="20" height="20" viewBox="0 0 48 48" aria-hidden="true" className={linked ? "" : "opacity-40 grayscale"}>
          <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
          <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
          <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
          <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
        </svg>
      </span>
      <span className="min-w-0 flex-1">
        <span className="block font-semibold leading-tight">{linked ? m.google.linked : m.google.notLinked}</span>
        <span className="block truncate text-xs text-smoke">{m.google.hint}</span>
        <ErrorBox message={error} />
      </span>
      {linked ? (
        canUnlink ? (
          <button onClick={unlink} disabled={busy} className="shrink-0 text-xs text-smoke underline disabled:opacity-50">
            {m.google.unlink}
          </button>
        ) : null
      ) : (
        <a href="/api/v1/auth/google/start?mode=link&next=/me" className="shrink-0 rounded-full bg-surface-2 px-3 py-1.5 text-xs font-semibold text-ink ring-1 ring-bone-2">
          {m.google.link}
        </a>
      )}
    </div>
  );
}
