"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { ErrorBox } from "@/components/ui";
import { getMessages } from "@/i18n";
import { clientApi, ClientApiError } from "@/lib/client-api";

const m = getMessages();

// สถานะการผูก LINE ในหน้า /me
export function LineSection({ linked, hasEmail }: { linked: boolean; hasEmail: boolean }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function unlink() {
    setBusy(true);
    setError(null);
    try {
      await clientApi("DELETE", "/api/v1/me/line");
      router.refresh();
    } catch (err) {
      setError(err instanceof ClientApiError ? err.message : m.errors.generic);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex items-center gap-3 px-4 py-3">
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-white" style={{ background: linked ? "#06C755" : "#9aa3bd" }}>
        <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
          <path d="M12 3C6.5 3 2 6.6 2 11c0 2.6 1.6 4.9 4 6.4-.1.9-.5 2.3-.6 2.6 0 .2.1.3.3.2.4-.1 3-1.7 4.2-2.5.7.1 1.4.2 2.1.2 5.5 0 10-3.6 10-8S17.5 3 12 3z" />
        </svg>
      </span>
      <span className="min-w-0 flex-1">
        <span className="block font-semibold leading-tight">{linked ? m.line.linked : m.line.notLinked}</span>
        <span className="block truncate text-xs text-smoke">{m.line.hint}</span>
        <ErrorBox message={error} />
      </span>
      {linked ? (
        hasEmail ? (
          <button onClick={unlink} disabled={busy} className="shrink-0 text-xs text-smoke underline disabled:opacity-50">
            {m.line.unlink}
          </button>
        ) : null
      ) : (
        <a href="/api/v1/auth/line/start?mode=link&next=/me" className="shrink-0 rounded-full bg-[#06C755] px-3 py-1.5 text-xs font-semibold text-white">
          {m.line.link}
        </a>
      )}
    </div>
  );
}
