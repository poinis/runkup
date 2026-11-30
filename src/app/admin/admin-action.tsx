"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { getMessages } from "@/i18n";
import { clientApi, ClientApiError } from "@/lib/client-api";

const m = getMessages();

// ปุ่มคำสั่งแอดมินแบบมี prompt เหตุผล (ระงับ) หรือไม่ต้องมี (ยกเลิกระงับ)
export function AdminAction({ url, label, danger = false, askNote = false }: { url: string; label: string; danger?: boolean; askNote?: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  async function run() {
    let note: string | undefined;
    if (askNote) {
      const v = prompt(m.admin.suspendPrompt);
      if (!v) return;
      note = v;
    }
    setBusy(true);
    try {
      await clientApi("POST", url, note ? { note } : {});
      router.refresh();
    } catch (err) {
      alert(err instanceof ClientApiError ? err.message : m.errors.generic);
    } finally {
      setBusy(false);
    }
  }
  return (
    <button onClick={run} disabled={busy} className={`rounded-lg px-3 py-1.5 text-xs font-semibold disabled:opacity-50 ${danger ? "border border-danger/40 text-danger" : "border border-ink/20"}`}>
      {label}
    </button>
  );
}
