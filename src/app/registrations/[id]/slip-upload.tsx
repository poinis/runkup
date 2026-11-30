"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { ErrorBox } from "@/components/ui";
import { getMessages } from "@/i18n";

const m = getMessages();

// แนบสลิป (ถ่ายรูป/เลือกไฟล์) → POST multipart → refresh หน้าสถานะ
export function SlipUpload({ registrationId, reupload = false }: { registrationId: number; reupload?: boolean }) {
  const router = useRouter();
  const ref = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function upload(file: File) {
    setBusy(true);
    setError(null);
    try {
      const fd = new FormData();
      fd.append("slip", file);
      const res = await fetch(`/api/v1/registrations/${registrationId}/slip`, { method: "POST", body: fd });
      const json = (await res.json()) as { error?: { message: string } };
      if (!res.ok) throw new Error(json.error?.message ?? m.errors.generic);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : m.errors.generic);
    } finally {
      setBusy(false);
      if (ref.current) ref.current.value = "";
    }
  }

  return (
    <div className="mt-4">
      <div className="text-sm font-medium">{reupload ? m.reg.slipReupload : m.reg.slipTitle}</div>
      <p className="mb-2 text-xs text-smoke">{m.reg.slipHint}</p>
      <label className={`flex cursor-pointer items-center justify-center rounded-lg bg-ink px-4 py-3 font-semibold text-bone ${busy ? "opacity-60" : ""}`}>
        {busy ? m.reg.slipUploading : `📎 ${m.reg.slipUpload}`}
        <input ref={ref} type="file" accept="image/*" className="hidden" disabled={busy} onChange={(e) => e.target.files?.[0] && upload(e.target.files[0])} />
      </label>
      <ErrorBox message={error} />
    </div>
  );
}
