"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { getMessages } from "@/i18n";
import { clientApi, ClientApiError } from "@/lib/client-api";

const m = getMessages();

// ปุ่มเปลี่ยน/ลบรูปโปรไฟล์ (ใต้การ์ด BIB ในหน้า /me)
export function AvatarUpload({ hasAvatar }: { hasAvatar: boolean }) {
  const router = useRouter();
  const ref = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function upload(file: File) {
    setBusy(true);
    setError(null);
    try {
      const fd = new FormData();
      fd.append("avatar", file);
      const res = await fetch("/api/v1/me/avatar", { method: "POST", body: fd });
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
  async function remove() {
    setBusy(true);
    try {
      await clientApi("DELETE", "/api/v1/me/avatar");
      router.refresh();
    } catch (err) {
      setError(err instanceof ClientApiError ? err.message : m.errors.generic);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="absolute right-3 -bottom-3 flex items-center gap-2 text-xs">
      {hasAvatar ? (
        <button onClick={remove} disabled={busy} className="rounded-full bg-surface px-2.5 py-1 text-smoke shadow-sm ring-1 ring-bone-2 disabled:opacity-50">
          {m.avatar.remove}
        </button>
      ) : null}
      <label
        className={`flex cursor-pointer items-center gap-1.5 rounded-full bg-navy px-3 py-1.5 font-semibold text-white shadow-md ring-2 ring-bib ${busy ? "opacity-60" : ""}`}
        title={hasAvatar ? m.avatar.change : m.avatar.add}
      >
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true">
          <path d="M4 8h3l2-3h6l2 3h3v11H4z" />
          <circle cx="12" cy="13" r="3.5" />
        </svg>
        {busy ? m.avatar.uploading : hasAvatar ? m.avatar.change : m.avatar.add}
        <input ref={ref} type="file" accept="image/*" className="hidden" disabled={busy} onChange={(e) => e.target.files?.[0] && upload(e.target.files[0])} />
      </label>
      {error ? <span role="alert" className="absolute top-full right-0 mt-1 whitespace-nowrap text-danger">{error}</span> : null}
    </div>
  );
}
